"use client";

import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { SubscriptionIcon } from "@/components/icons";
import { SiteIcon } from "@/components/site-icon";
import { Button, Card, cx, EmptyState, Field, Input, Modal, PageHeader, Select, SwipeRow, Switch, useNow } from "@/components/ui";
import { addDays, dayDiff } from "@/lib/capture/time";
import { deleteRow, insertRow, updateRow, useTable } from "@/lib/data";
import { formatPrice, parsePrice } from "@/lib/price-format";
import { CYCLES, guessSite, nextRenewal, renewalsBetween, subscriptionTotals, toTry, type Rates } from "@/lib/subscriptions";
import type { Subscription, SubscriptionCycle } from "@/lib/types";
import { normalizeUrl, shortHash } from "@/lib/url";
import { useRates } from "@/lib/use-rates";

const CURRENCIES = ["TRY", "USD", "EUR", "GBP"];
const MIN_DATE = "2000-01-01";
const MAX_DATE = "2100-12-31";

/** Cihazın yerel günü (YYYY-MM-DD) */
const localDate = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

const lira = (value: number) => formatPrice(Math.round(value), "TRY");

const iconSrc = (s: Subscription) => (s.url ? `/api/links/icon?t=subscriptions&id=${s.id}&v=${shortHash(s.url)}` : null);

function renewalText(date: string, today: string) {
  const days = dayDiff(today, date);
  if (days === 0) return "Bugün yenileniyor";
  if (days === 1) return "Yarın yenileniyor";
  const year = date.slice(0, 4) === today.slice(0, 4) ? undefined : "numeric";
  return `${days} gün sonra · ${new Date(`${date}T00:00:00Z`).toLocaleDateString("tr-TR", { day: "numeric", month: "short", year, timeZone: "UTC" })}`;
}

export default function SubscriptionsPage() {
  const subs = useTable("subscriptions");
  const now = useNow();
  const { rates, loading, failed } = useRates(subs.rows.map((s) => s.currency));
  const [editing, setEditing] = useState<string | "new" | null>(null);
  const today = now ? localDate(now) : null;
  const edited = subs.rows.find((s) => s.id === editing);

  return (
    <>
      <PageHeader
        title="Abonelikler"
        action={
          <Button variant="primary" onClick={() => setEditing("new")} disabled={!today}>
            <Plus className="size-4" />
            Abonelik ekle
          </Button>
        }
      />

      {!subs.loaded || !today ? (
        <div className="space-y-4">
          <div className="skeleton h-32" />
          <div className="skeleton h-40" />
        </div>
      ) : subs.rows.length === 0 ? (
        <EmptyState icon={<SubscriptionIcon />} title="Henüz abonelik yok" hint="Düzenli ödediğin ilk hizmeti ekle." />
      ) : (
        <div className="space-y-4">
          <Summary subs={subs.rows} rates={rates} today={today} loading={loading} failed={failed} />
          <Lists subs={subs.rows} rates={rates} today={today} onEdit={setEditing} />
        </div>
      )}

      {today && (editing === "new" || edited) && <SubscriptionModal key={editing} sub={edited ?? null} today={today} onClose={() => setEditing(null)} />}
    </>
  );
}

function Summary({ subs, rates, today, loading, failed }: { subs: Subscription[]; rates: Rates; today: string; loading: boolean; failed: boolean }) {
  const totals = subscriptionTotals(subs, rates, today);
  const converted = subs.some((s) => s.active && s.currency !== "TRY" && rates[s.currency]);

  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div className="min-w-0">
          <p className="text-[13px] font-medium text-muted">Aylık toplam</p>
          <p className="tabular font-display text-4xl font-semibold wrap-anywhere">{lira(totals.monthly)}</p>
        </div>
        <dl className="flex flex-wrap gap-x-8 gap-y-3">
          <div>
            <dt className="text-xs text-faint">Yıllık</dt>
            <dd className="tabular text-base font-semibold">{lira(totals.yearly)}</dd>
          </div>
          <div>
            <dt className="text-xs text-faint">30 gün içinde ödenecek</dt>
            <dd className="tabular text-base font-semibold">{lira(totals.next30)}</dd>
          </div>
        </dl>
      </div>
      <div aria-live="polite">
        {totals.missing.length > 0 &&
          (loading ? (
            <p className="mt-3 text-[13px] text-muted">Kur bakılıyor…</p>
          ) : (
            <p className="mt-3 text-[13px] text-warn">{totals.missing.join(", ")} kuru alınamadı; bu abonelikler toplama katılmadı.</p>
          ))}
        {converted && (
          <p className="mt-3 text-xs text-faint">{failed ? "Kur yenilenemedi; döviz tutarları son alınan kurla çevrildi." : "Döviz tutarları güncel kurla çevrildi."}</p>
        )}
      </div>
    </Card>
  );
}

function Lists({ subs, rates, today, onEdit }: { subs: Subscription[]; rates: Rates; today: string; onEdit: (id: string) => void }) {
  const active = subs
    .filter((s) => s.active)
    .map((sub) => ({ sub, date: nextRenewal(sub.renews_on, sub.cycle, today) }))
    .sort((a, b) => a.date.localeCompare(b.date) || a.sub.name.localeCompare(b.sub.name, "tr-TR"));
  const paused = subs.filter((s) => !s.active).sort((a, b) => a.name.localeCompare(b.name, "tr-TR"));

  return (
    <>
      {active.length > 0 && (
        <Card className="px-4 py-1">
          <ul className="divide-y divide-line">
            {active.map(({ sub, date }) => (
              <Row key={sub.id} sub={sub} date={date} today={today} rates={rates} onEdit={onEdit} />
            ))}
          </ul>
        </Card>
      )}
      {paused.length > 0 && (
        <section>
          <h2 className="mb-2 px-1 text-[13px] font-medium text-muted">Durdurulanlar</h2>
          <Card className="px-4 py-1">
            <ul className="divide-y divide-line">
              {paused.map((sub) => (
                <Row key={sub.id} sub={sub} date={null} today={today} rates={rates} onEdit={onEdit} />
              ))}
            </ul>
          </Card>
        </section>
      )}
    </>
  );
}

/** date null: durdurulmuş abonelik (yenilenme yazılmaz, satır soluk) */
function Row({ sub, date, today, rates, onEdit }: { sub: Subscription; date: string | null; today: string; rates: Rates; onEdit: (id: string) => void }) {
  const src = iconSrc(sub);
  const converted = sub.currency === "TRY" ? null : toTry(sub.amount, sub.currency, rates);

  return (
    <li>
      <SwipeRow
        actions={[
          { label: "Düzenle", icon: <Pencil className="size-4" />, tone: "muted", onClick: () => onEdit(sub.id) },
          { label: "Sil", icon: <Trash2 className="size-4" />, tone: "danger", onClick: () => void deleteRow("subscriptions", sub.id) },
        ]}
      >
        <button type="button" onClick={() => onEdit(sub.id)} className="block w-full bg-surface py-3 text-left">
          {/* Soluklaştırma içeride: satır zemini opak kalmazsa kaydırma düğmeleri alttan görünür */}
          <span className={cx("flex items-center gap-3", !date && "opacity-60")}>
            <SiteIcon key={src} title={sub.name} src={src} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{sub.name}</span>
              {date && <span className={cx("block text-xs", dayDiff(today, date) <= 3 ? "font-semibold text-warn" : "text-muted")}>{renewalText(date, today)}</span>}
            </span>
            <span className="shrink-0 text-right">
              <span className="tabular block text-sm font-semibold">
                {formatPrice(sub.amount, sub.currency)}
                <span className="text-xs font-normal text-faint"> / {CYCLES[sub.cycle].short}</span>
              </span>
              {converted !== null && <span className="tabular block text-xs text-faint">≈ {lira(converted)}</span>}
            </span>
          </span>
        </button>
      </SwipeRow>
    </li>
  );
}

function SubscriptionModal({ sub, today, onClose }: { sub: Subscription | null; today: string; onClose: () => void }) {
  // Açılıştaki değerler: hangi alanın elle değiştirildiğini bunlarla anlarız
  const [initial] = useState(() => ({
    url: sub?.url ?? "",
    amount: sub ? sub.amount.toLocaleString("tr-TR", { maximumFractionDigits: 2 }) : "",
    cycle: sub?.cycle ?? ("monthly" as SubscriptionCycle),
    date: sub ? nextRenewal(sub.renews_on, sub.cycle, today) : renewalsBetween(today, "monthly", addDays(today, 1), addDays(today, 40))[0],
  }));
  const [name, setName] = useState(sub?.name ?? "");
  const [amountText, setAmountText] = useState(initial.amount);
  const [currency, setCurrency] = useState(sub?.currency ?? "TRY");
  const [cycle, setCycle] = useState<SubscriptionCycle>(initial.cycle);
  const [date, setDate] = useState(initial.date);
  const [address, setAddress] = useState(initial.url);
  const [note, setNote] = useState(sub?.note ?? "");
  const [active, setActive] = useState(sub?.active ?? true);

  const currencies = sub && !CURRENCIES.includes(sub.currency) ? [...CURRENCIES, sub.currency] : CURRENCIES;
  const amount = parsePrice(amountText);
  const badAmount = Boolean(amountText.trim()) && amount === null;
  const badUrl = Boolean(address.trim()) && address.trim() !== initial.url && !normalizeUrl(address);
  const badDate = Boolean(date) && (date < MIN_DATE || date > MAX_DATE);
  const valid = Boolean(name.trim()) && amount !== null && Boolean(date) && !badDate && !badUrl;

  async function save() {
    if (!valid || amount === null) return;
    const values = {
      name: name.trim(),
      url: !address.trim() ? guessSite(name) : address.trim() === initial.url ? initial.url : normalizeUrl(address),
      amount,
      currency,
      cycle,
      // Tarih ve dönem aynıysa kayıtlı gün korunur: ayın 31'i gibi asıl ödeme günü kaymasın
      renews_on: sub && date === initial.date && cycle === initial.cycle ? sub.renews_on : date,
      note: note.trim(),
      active,
    };
    onClose();
    if (sub) await updateRow("subscriptions", sub.id, values);
    else await insertRow("subscriptions", values);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={sub ? "Aboneliği düzenle" : "Abonelik ekle"}
      footer={
        <>
          {sub && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                void deleteRow("subscriptions", sub.id);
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
      <Field label="Ad">
        <Input autoFocus maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="örn. Netflix" />
      </Field>
      <div className="grid grid-cols-[minmax(0,1fr)_6.5rem] gap-3">
        <Field label="Tutar">
          <Input inputMode="decimal" value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="149,99" />
        </Field>
        <Field label="Para birimi">
          <Select value={currency} onChange={(e) => setCurrency(e.target.value)}>
            {currencies.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      {badAmount && (
        <p role="alert" className="text-xs text-danger">
          Geçerli bir tutar yaz.
        </p>
      )}
      <Field label="Dönem">
        <Select value={cycle} onChange={(e) => setCycle(e.target.value as SubscriptionCycle)}>
          {Object.entries(CYCLES).map(([value, c]) => (
            <option key={value} value={value}>
              {c.label}
            </option>
          ))}
        </Select>
      </Field>
      <Field label="Sıradaki yenilenme">
        <Input type="date" className="min-w-0" min={MIN_DATE} max={MAX_DATE} value={date} onChange={(e) => setDate(e.target.value)} />
      </Field>
      {badDate && (
        <p role="alert" className="text-xs text-danger">
          2000 ile 2100 arasında bir tarih seç.
        </p>
      )}
      <Field label="Site (isteğe bağlı)" hint="Logo buradan alınır; boş bırakırsan bilinen hizmetlerde ad yeterli.">
        <Input inputMode="url" autoCapitalize="none" autoCorrect="off" spellCheck={false} maxLength={2000} value={address} onChange={(e) => setAddress(e.target.value)} placeholder="netflix.com" />
      </Field>
      {badUrl && (
        <p role="alert" className="text-xs text-danger">
          Geçerli bir web adresi yaz.
        </p>
      )}
      <Field label="Not">
        <Input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} />
      </Field>
      {sub && (
        <div className="flex items-center justify-between gap-3">
          <span className="text-sm font-medium">Etkin</span>
          <Switch label="Etkin" checked={active} onChange={setActive} />
        </div>
      )}
    </Modal>
  );
}
