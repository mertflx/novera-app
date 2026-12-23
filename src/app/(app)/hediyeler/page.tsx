"use client";

import { ExternalLink, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { GiftIcon } from "@/components/icons";
import { AutoTextarea, Button, Card, cx, EmptyState, Field, Input, Modal, PageHeader, SwipeRow, useNow } from "@/components/ui";
import { deleteRow, insertRow, refreshTable, updateRow, useSettings, useTable } from "@/lib/data";
import { timeAgo } from "@/lib/dates";
import { formatPrice, parsePrice } from "@/lib/price-format";
import type { GiftIdea } from "@/lib/types";
import { displayUrl, normalizeUrl } from "@/lib/url";

/** Sayfa bu süreden uzun arka planda kalırsa yeniden kilitlenir; mağaza linkine kısa bakış kilitlemez. */
const RELOCK_MS = 2 * 60_000;

export default function GiftsPage() {
  const { settings, loaded } = useSettings();
  // Yalnızca bellekte: sayfadan çıkınca yeniden kilitlenir
  const [unlocked, setUnlocked] = useState(false);

  useEffect(() => {
    if (!unlocked) return;
    let hiddenAt = document.hidden ? Date.now() : 0;
    const onVisibility = () => {
      if (document.hidden) hiddenAt = Date.now();
      else if (hiddenAt && Date.now() - hiddenAt > RELOCK_MS) setUnlocked(false);
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [unlocked]);

  if (!loaded || !settings) return <div className="skeleton h-40" />;
  if (settings.gift_pin && !unlocked) return <PinGate pin={settings.gift_pin} onUnlock={() => setUnlocked(true)} />;
  return <GiftList />;
}

function PinGate({ pin, onUnlock }: { pin: string; onUnlock: () => void }) {
  const [value, setValue] = useState("");
  const [wrong, setWrong] = useState(false);

  function change(raw: string) {
    const next = raw.replace(/\D/g, "").slice(0, 4);
    if (next.length < 4) {
      setValue(next);
      if (next) setWrong(false);
    } else if (next === pin) {
      onUnlock();
    } else {
      setValue("");
      setWrong(true);
    }
  }

  return (
    <div className="mx-auto flex max-w-xs flex-col items-center gap-4 py-12 text-center">
      <span className="flex size-11 items-center justify-center rounded-xl bg-surface-2 text-muted">
        <GiftIcon className="size-5" />
      </span>
      <h1 className="font-display text-[26px] font-semibold">Hediye Fikirleri</h1>
      <div className="relative flex gap-3 rounded-xl border border-line bg-surface-2 px-6 py-4 focus-within:border-accent-text">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} aria-hidden="true" className={cx("size-3 rounded-full", i < value.length ? "bg-accent" : "bg-surface-3")} />
        ))}
        {/* Gerçek giriş noktaların üstünde görünmez durur; dokununca klavye açılır */}
        <input
          autoFocus
          type="password"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          aria-label="4 haneli PIN"
          value={value}
          onChange={(e) => change(e.target.value)}
          className="absolute inset-0 size-full text-base opacity-0"
        />
      </div>
      <p role="alert" className="min-h-5 text-[13px] text-danger">
        {wrong ? "PIN yanlış" : ""}
      </p>
    </div>
  );
}

function GiftList() {
  const gifts = useTable("gift_ideas");
  const [detail, setDetail] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const list = [...gifts.rows].sort((a, b) => b.created_at.localeCompare(a.created_at));
  const opened = gifts.rows.find((g) => g.id === detail);
  const edited = gifts.rows.find((g) => g.id === editing);

  return (
    <>
      <PageHeader
        title="Hediye Fikirleri"
        subtitle="Aklına gelen hediye fikirleri, linkleri ve fiyatlarıyla."
        action={
          <Button variant="primary" onClick={() => setEditing("new")}>
            <Plus className="size-4" />
            Fikir ekle
          </Button>
        }
      />

      {!gifts.loaded ? (
        <div className="skeleton h-40" />
      ) : list.length === 0 ? (
        <EmptyState icon={<GiftIcon />} title="Henüz fikir yok" hint="Aklına gelen ilk hediye fikrini ekle." />
      ) : (
        <Card className="px-4 py-1">
          <ul className="divide-y divide-line">
            {list.map((gift) => (
              <li key={gift.id}>
                <SwipeRow
                  actions={[
                    { label: "Düzenle", icon: <Pencil className="size-4" />, tone: "muted", onClick: () => setEditing(gift.id) },
                    { label: "Sil", icon: <Trash2 className="size-4" />, tone: "danger", onClick: () => void deleteRow("gift_ideas", gift.id) },
                  ]}
                >
                  <button type="button" onClick={() => setDetail(gift.id)} className="flex w-full items-center gap-3 bg-surface py-3 text-left">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{gift.title}</span>
                      {gift.note && <span className="block truncate text-xs text-muted">{gift.note}</span>}
                      {gift.url && <span className="block truncate text-xs text-faint">{displayUrl(gift.url)}</span>}
                    </span>
                    {gift.price != null && <span className="tabular shrink-0 text-sm font-semibold">{formatPrice(gift.price, gift.currency)}</span>}
                  </button>
                </SwipeRow>
              </li>
            ))}
          </ul>
        </Card>
      )}

      {opened && (
        <GiftDetail
          key={`${opened.id}:${opened.url}`}
          gift={opened}
          onClose={() => setDetail(null)}
          onEdit={() => {
            setDetail(null);
            setEditing(opened.id);
          }}
        />
      )}
      {(editing === "new" || edited) && <GiftModal key={editing} gift={edited ?? null} onClose={() => setEditing(null)} />}
    </>
  );
}

type Fresh = { price: number; currency: string; checkedAt: string };

function GiftDetail({ gift, onClose, onEdit }: { gift: GiftIdea; onClose: () => void; onEdit: () => void }) {
  const now = useNow();
  const [check, setCheck] = useState<"loading" | "failed" | Fresh | null>(gift.url ? "loading" : null);
  const { id, url } = gift;

  useEffect(() => {
    if (!url) return;
    const abort = new AbortController();
    // Bir sonraki tura ertelenir: StrictMode'un ilk (hemen temizlenen) çalışması istek göndermez
    const timer = setTimeout(async () => {
      try {
        const res = await fetch("/api/gifts/price", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id }),
          signal: abort.signal,
        });
        const data = res.ok ? ((await res.json()) as Fresh | { price: null }) : null;
        if (abort.signal.aborted) return;
        if (data && typeof data.price === "number") {
          setCheck(data);
          refreshTable("gift_ideas");
        } else setCheck("failed");
      } catch {
        if (!abort.signal.aborted) setCheck("failed");
      }
    });
    return () => {
      clearTimeout(timer);
      abort.abort();
    };
  }, [id, url]);

  const fresh = typeof check === "object" ? check : null;
  const price = fresh?.price ?? gift.price;
  const checkedAt = fresh?.checkedAt ?? gift.price_checked_at;

  return (
    <Modal
      open
      onClose={onClose}
      title="Hediye fikri"
      footer={
        <>
          <Button
            variant="ghost"
            className="mr-auto"
            onClick={() => {
              onClose();
              void deleteRow("gift_ideas", id);
            }}
          >
            <Trash2 className="size-4" />
            Sil
          </Button>
          <Button onClick={onEdit}>
            <Pencil className="size-4" />
            Düzenle
          </Button>
        </>
      }
    >
      <h3 className="text-lg font-semibold wrap-anywhere">{gift.title}</h3>
      {gift.note && <p className="text-sm whitespace-pre-wrap text-muted wrap-anywhere">{gift.note}</p>}
      <div aria-live="polite">
        {price != null && (
          <>
            <p className="tabular text-2xl font-semibold">{formatPrice(price, fresh?.currency ?? gift.currency)}</p>
            {checkedAt && now && <p className="text-xs text-faint">{timeAgo(checkedAt, now)} güncellendi</p>}
          </>
        )}
        {check === "loading" && <p className="mt-1 text-[13px] text-muted">Fiyat bakılıyor…</p>}
        {check === "failed" && <p className="mt-1 text-[13px] text-muted">Güncel fiyat alınamadı, linkten bakabilirsin.</p>}
      </div>
      {url && (
        <a
          href={url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-10 items-center justify-center gap-2 rounded-[10px] bg-accent px-4 text-sm font-semibold text-on-accent transition-colors hover:bg-accent-hover"
        >
          <ExternalLink className="size-4" />
          Linke git
        </a>
      )}
    </Modal>
  );
}

function GiftModal({ gift, onClose }: { gift: GiftIdea | null; onClose: () => void }) {
  // Açılıştaki değerler: hangi alanın elle değiştirildiğini bunlarla anlarız
  const [initial] = useState(() => ({
    url: gift?.url ?? "",
    price: gift?.price != null ? gift.price.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "",
  }));
  const [title, setTitle] = useState(gift?.title ?? "");
  const [address, setAddress] = useState(initial.url);
  const [note, setNote] = useState(gift?.note ?? "");
  const [priceText, setPriceText] = useState(initial.price);

  const urlChanged = address.trim() !== initial.url;
  const url = !address.trim() ? null : urlChanged ? normalizeUrl(address) : initial.url;
  const badUrl = Boolean(address.trim()) && !url;
  const price = parsePrice(priceText);
  const badPrice = Boolean(priceText.trim()) && price === null;
  const valid = Boolean(title.trim()) && !badUrl && !badPrice;

  async function save() {
    if (!valid) return;
    const priced =
      priceText !== initial.price
        ? { price, price_checked_at: price === null ? null : new Date().toISOString() }
        : urlChanged
          ? { price: null, price_checked_at: null } // eski fiyat eski linke aitti
          : { price: gift?.price ?? null, price_checked_at: gift?.price_checked_at ?? null };
    const values = { title: title.trim(), url, note: note.trim(), currency: gift?.currency ?? "TRY", ...priced };
    onClose();
    if (gift) await updateRow("gift_ideas", gift.id, values);
    else await insertRow("gift_ideas", values);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={gift ? "Fikri düzenle" : "Hediye fikri ekle"}
      footer={
        <>
          {gift && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                void deleteRow("gift_ideas", gift.id);
              }}
            >
              <Trash2 className="size-4" />
              Sil
            </Button>
          )}
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={save} disabled={!valid}>
            Kaydet
          </Button>
        </>
      }
    >
      <Field label="Fikir">
        <Input autoFocus maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="örn. Seramik kupa" />
      </Field>
      <Field label="Link (isteğe bağlı)">
        <Input inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={2000} value={address} onChange={(e) => setAddress(e.target.value)} />
      </Field>
      {badUrl && (
        <p role="alert" className="text-xs text-danger">
          Geçerli bir web adresi yaz.
        </p>
      )}
      <Field label="Not">
        <AutoTextarea rows={2} maxLength={1000} className="max-h-[30dvh]" value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      <Field label={`Fiyat (${gift?.currency ?? "TRY"}, isteğe bağlı)`}>
        <Input inputMode="decimal" value={priceText} onChange={(e) => setPriceText(e.target.value)} placeholder="1.250,50" />
      </Field>
      {badPrice && (
        <p role="alert" className="text-xs text-danger">
          Geçerli bir fiyat yaz.
        </p>
      )}
    </Modal>
  );
}
