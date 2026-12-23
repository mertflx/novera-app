"use client";

import { ImageUp, LoaderCircle, Pencil, Plus, Trash2 } from "lucide-react";
import { PortfolioIcon } from "@/components/icons";
import { useRef, useState } from "react";
import { Button, Card, cx, EmptyState, Field, Input, Modal, PageHeader, SwipeRow } from "@/components/ui";
import { deleteRow, insertRow, updateRow, updateSettings, useSettings, useTable } from "@/lib/data";
import { imageCanvas } from "@/lib/image";
import { displaySymbol, HOLDING_SYMBOL, isFund, type HoldingDraft } from "@/lib/holding-import";
import { money, percent, portfolioTotals, useQuotes } from "@/lib/quotes";
import { toast } from "@/lib/toast";
import type { Holding } from "@/lib/types";

const num = (v: string) => Number(v.replace(",", "."));

type Found = { rows: HoldingDraft[]; local: boolean };

export default function PortfolioPage() {
  const holdings = useTable("holdings");
  const { settings, loaded: settingsLoaded } = useSettings();
  const [cashEditing, setCashEditing] = useState(false);
  const { quotes, loading, failed } = useQuotes(holdings.rows);
  const [editing, setEditing] = useState<Holding | "new" | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  const [reading, setReading] = useState<"groq" | "ocr" | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const totals = portfolioTotals(holdings.rows, quotes, settings?.portfolio_cash_try ?? null);
  const rows = [...holdings.rows].sort((a, b) => ((quotes[b.symbol]?.price ?? 0) * (b.quantity ?? 0) || b.snapshot_value || 0) - ((quotes[a.symbol]?.price ?? 0) * (a.quantity ?? 0) || a.snapshot_value || 0));

  async function onPick(file: File | undefined) {
    if (!file || reading) return;
    setReading("groq");
    try {
      const canvas = await imageCanvas(file, 1800);
      const image = canvas.toDataURL("image/jpeg", 0.85);
      const res = await fetch("/api/holdings/import", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ image }), signal: AbortSignal.timeout(30000),
      }).catch(() => null);
      const data = await res?.json().catch(() => null);
      if (res?.ok && Array.isArray(data?.holdings) && data.holdings.length > 0) {
        setFound({ rows: data.holdings, local: false });
        return;
      }
      if (res && !res.ok && res.status < 500 && ![408, 413, 429].includes(res.status)) {
        toast(data?.error ?? "Görüntü okunamadı.", "error");
        return;
      }
      setReading("ocr");
      const { importWithOcr } = await import("@/lib/portfolio-ocr");
      const rows = await importWithOcr(await imageCanvas(file, 3000));
      if (rows.length) setFound({ rows, local: true });
      else toast("Görüntüde aktarılabilir hisse veya fon bulunamadı. Daha net bir görüntü dene.", "error");
    } catch {
      toast("Görüntü okunamadı, tekrar dene.", "error");
    } finally {
      setReading(null);
      if (fileRef.current) fileRef.current.value = "";
    }
  }

  const importButton = (
    <Button onClick={() => fileRef.current?.click()} disabled={reading !== null}>
      {reading ? <LoaderCircle className="size-4 animate-spin" /> : <ImageUp className="size-4" />}
      {reading ? (
        reading === "ocr" ? "Cihazda okunuyor…" : "Okunuyor…"
      ) : (
        <>
          <span className="sm:hidden">Görüntüden</span>
          <span className="hidden sm:inline">Görüntüden aktar</span>
        </>
      )}
    </Button>
  );

  return (
    <>
      <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => void onPick(e.target.files?.[0])} />
      <PageHeader
        title="Portföy"
        subtitle="Hisselerini ve yatırım fonlarını takip et. Fiyatlar yaklaşık 15 dakika gecikmeli olabilir."
        action={
          <>
            {importButton}
            <Button onClick={() => setCashEditing(true)} disabled={!settingsLoaded}>Nakit</Button>
            <Button variant="primary" onClick={() => setEditing("new")}>
              <Plus className="size-4" />
              Hisse ekle
            </Button>
          </>
        }
      />

      {!holdings.loaded || !settingsLoaded ? (
        <div className="skeleton h-56" />
      ) : holdings.rows.length === 0 && settings?.portfolio_cash_try == null ? (
        <EmptyState icon={<PortfolioIcon />} title="Portföy boş" hint="BIST hisseleri için sembolün sonuna .IS ekle (örn. THYAO.IS). ABD hisseleri için doğrudan sembol (örn. AAPL). Ya da aracı kurum uygulamandan bir ekran görüntüsü yükle." action={importButton} />
      ) : (
        <div className="space-y-4 md:space-y-5">
          {totals.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {totals.map((t) => {
                const base = t.quotedValue - t.dayChange;
                const gain = t.cost ? t.quotedValue - t.cost : null;
                return (
                  <Card key={t.currency} className="p-5">
                    <p className="text-[13px] font-medium text-muted">Toplam değer · {t.currency}</p>
                    <p className="tabular mt-1 text-3xl font-semibold tracking-tight">{money(t.value, t.currency)}</p>
                    {t.snapshotValue > 0 && <p className="mt-1 text-xs text-faint">Kayıtlı değer: {money(t.snapshotValue, t.currency)}</p>}
                    {t.currency === "TRY" && settings?.portfolio_cash_try != null && <button type="button" onClick={() => setCashEditing(true)} className="mt-1 text-xs text-muted underline decoration-dotted underline-offset-2">Nakit: {money(t.cash, "TRY")}{settings.portfolio_cash_checked_at ? ` · ${new Date(settings.portfolio_cash_checked_at).toLocaleDateString("tr-TR")}` : ""}</button>}
                    {t.unpriced > 0 && <p className="mt-1 text-xs text-warn">{t.unpriced} varlığın değeri alınamadı; toplam eksik olabilir.</p>}
                    {t.dayKnown && <p className={cx("tabular mt-1 text-sm font-medium", t.dayChange >= 0 ? "text-success" : "text-danger")}>
                      {t.dayChange >= 0 ? "+" : "−"}{money(Math.abs(t.dayChange), t.currency)} · {percent(base ? t.dayChange / base : 0)} bugün (fiyatı alınan hisseler)
                    </p>}
                    {t.weekKnown && (
                      <p className={cx("tabular mt-0.5 text-sm font-medium", t.weekChange >= 0 ? "text-success" : "text-danger")}>
                        {t.weekChange >= 0 ? "+" : "−"}{money(Math.abs(t.weekChange), t.currency)} · {percent(t.quotedValue - t.weekChange ? t.weekChange / (t.quotedValue - t.weekChange) : 0)} bu hafta (fiyatı alınan hisseler)
                      </p>
                    )}
                    {gain !== null && t.cost ? (
                      <p className="tabular mt-3 border-t border-line pt-3 text-[13px] text-muted">
                        Fiyatı alınan hisselerin kâr/zararı:{" "}
                        <span className={cx("font-semibold", gain >= 0 ? "text-success" : "text-danger")}>
                          {gain >= 0 ? "+" : "−"}
                          {money(Math.abs(gain), t.currency)} ({percent(gain / t.cost)})
                        </span>
                      </p>
                    ) : null}
                  </Card>
                );
              })}
            </div>
          )}
          {failed && <p className="rounded-xl bg-warn-soft px-4 py-3 text-sm text-warn">Fiyatlar şu an alınamıyor; biraz sonra yeniden denenecek.</p>}

          <Card className="overflow-hidden">
            <div className="hidden grid-cols-[1.6fr_1fr_1fr_1fr_1fr] gap-3 border-b border-line px-5 py-3 text-xs font-medium text-faint md:grid">
              <span>Varlık</span>
              <span className="text-right">Adet</span>
              <span className="text-right">Fiyat</span>
              <span className="text-right">Bugün</span>
              <span className="text-right">Değer</span>
            </div>
            <ul className="divide-y divide-line">
              {rows.map((h) => {
                const q = quotes[h.symbol];
                const change = q && q.previousClose ? q.price / q.previousClose - 1 : null;
                const gain = q && h.avg_cost ? q.price / h.avg_cost - 1 : null;
                return (
                  <li key={h.id}>
                    <SwipeRow
                      className="rounded-none"
                      actions={[
                        { label: "Düzenle", icon: <Pencil />, tone: "muted", onClick: () => setEditing(h) },
                        { label: "Sil", icon: <Trash2 />, tone: "danger", onClick: () => void deleteRow("holdings", h.id) },
                      ]}
                    >
                    <button type="button" onClick={() => setEditing(h)} className="grid w-full grid-cols-[1fr_auto] items-center gap-3 bg-surface px-5 py-3.5 text-left transition-colors hover:bg-surface-2 md:grid-cols-[1.6fr_1fr_1fr_1fr_1fr]">
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{displaySymbol(h.symbol)}</span>
                        <span className="block truncate text-xs text-faint">
                          {isFund(h.symbol) ? "Yatırım fonu" : q?.name || h.name || (loading ? "Yükleniyor…" : "Fiyat bulunamadı")}
                          {h.quantity !== null && <span className="md:hidden"> · {h.quantity.toLocaleString("tr-TR")} adet</span>}
                        </span>
                      </span>
                      <span className="tabular hidden text-right text-sm text-muted md:block">{h.quantity?.toLocaleString("tr-TR") ?? "—"}</span>
                      <span className="tabular hidden text-right text-sm md:block">{q ? money(q.price, q.currency) : "—"}</span>
                      <span className={cx("tabular hidden text-right text-sm font-medium md:block", change === null ? "text-faint" : change >= 0 ? "text-success" : "text-danger")}>
                        {change === null ? "—" : percent(change)}
                      </span>
                      <span className="tabular text-right">
                        <span className="block text-sm font-semibold">{q && h.quantity !== null ? money(q.price * h.quantity, q.currency) : h.snapshot_value ? money(h.snapshot_value, "TRY") : "—"}</span>
                        <span className={cx("block text-xs font-medium md:hidden", change === null ? "text-faint" : change >= 0 ? "text-success" : "text-danger")}>
                          {change === null ? "" : `${percent(change)} bugün`}
                        </span>
                        {!q && h.snapshot_value !== null && <span className="block text-xs text-faint">Aktarılan değer</span>}
                        {gain !== null && <span className={cx("hidden text-xs md:block", gain >= 0 ? "text-success" : "text-danger")}>{percent(gain)} toplam</span>}
                      </span>
                    </button>
                    </SwipeRow>
                  </li>
                );
              })}
            </ul>
          </Card>
          <p className="text-xs text-faint">Bu ekran yalnızca bilgi amaçlıdır; yatırım tavsiyesi değildir.</p>
        </div>
      )}

      {cashEditing && settings && <CashModal initial={settings.portfolio_cash_try} onClose={() => setCashEditing(false)} />}
      {found && <ImportModal found={found} existing={holdings.rows} onClose={() => setFound(null)} />}
      {editing && <HoldingModal key={editing === "new" ? "new" : editing.id} holding={editing === "new" ? null : editing} onClose={() => setEditing(null)} />}
    </>
  );
}

function CashModal({ initial, onClose }: { initial: number | null; onClose: () => void }) {
  const [value, setValue] = useState(initial == null ? "" : String(initial));
  const [saving, setSaving] = useState(false);
  const amount = value.trim() ? num(value) : null;
  const valid = amount === null || (Number.isFinite(amount) && amount >= 0);
  async function save() {
    if (!valid || saving) return;
    setSaving(true);
    await updateSettings({ portfolio_cash_try: amount, portfolio_cash_checked_at: amount === null ? null : new Date().toISOString() });
    onClose();
  }
  return <Modal open onClose={onClose} title="Nakit bakiyesi" footer={<><Button onClick={onClose}>Vazgeç</Button><Button variant="primary" disabled={!valid || saving} onClick={() => void save()}>Kaydet</Button></>}>
    <Field label="Nakit (TL)" hint="Aracı kurumundaki son nakit bakiyen. Bilinmiyorsa boş bırak.">
      <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} placeholder="0,00" />
    </Field>
  </Modal>;
}

function HoldingModal({ holding, onClose }: { holding: Holding | null; onClose: () => void }) {
  const [symbol, setSymbol] = useState(holding?.symbol ?? "");
  const [quantity, setQuantity] = useState(holding?.quantity != null ? String(holding.quantity) : "");
  const [cost, setCost] = useState(holding?.avg_cost != null ? String(holding.avg_cost) : "");
  const fund = isFund(symbol);
  const [value, setValue] = useState(holding?.snapshot_value ? String(holding.snapshot_value) : "");
  const sym = symbol.trim().toUpperCase();
  const qty = quantity.trim() ? num(quantity) : null;
  const snapshot = (fund || sym.endsWith(".IS")) && value.trim() ? num(value) : null;
  const costNum = cost.trim() ? num(cost) : null;
  const valid = validDraft(sym, qty, costNum, snapshot);

  async function save() {
    if (!valid) return;
    const values = { symbol: sym, quantity: qty, avg_cost: costNum, snapshot_value: snapshot, name: holding?.name ?? "" };
    onClose();
    if (holding) await updateRow("holdings", holding.id, values);
    else await insertRow("holdings", values);
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={fund ? "Fonu düzenle" : holding ? "Hisseyi düzenle" : "Hisse ekle"}
      footer={
        <>
          {holding && (
            <Button
              variant="ghost"
              className="mr-auto"
              onClick={() => {
                onClose();
                void deleteRow("holdings", holding.id);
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
      <Field label="Sembol" hint="BIST: THYAO.IS · ABD: AAPL · Fon: FON.TMG">
        <Input autoFocus value={symbol} onChange={(e) => setSymbol(e.target.value.toUpperCase())} placeholder="THYAO.IS" autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Adet">
          <Input inputMode="decimal" value={quantity} onChange={(e) => setQuantity(e.target.value)} placeholder="100" />
        </Field>
        <Field label="Ort. maliyet (isteğe bağlı)">
          <Input inputMode="decimal" value={cost} onChange={(e) => setCost(e.target.value)} placeholder="—" />
        </Field>
      </div>
      {(fund || sym.endsWith(".IS")) && <Field label="Aktarılan değer (TL)" hint="Canlı fiyat bulunamazsa kullanılır.">
        <Input inputMode="decimal" value={value} onChange={(e) => setValue(e.target.value)} />
      </Field>}
    </Modal>
  );
}

function validDraft(symbol: string, quantity: number | null, cost: number | null, value: number | null) {
  const fund = isFund(symbol);
  return HOLDING_SYMBOL.test(symbol) && (!fund || /^FON\.[A-Z0-9]{3}$/.test(symbol))
    && (quantity === null ? fund && value !== null : Number.isFinite(quantity) && quantity > 0)
    && (cost === null || (Number.isFinite(cost) && cost >= 0))
    && (value === null || (Number.isFinite(value) && value > 0));
}

type Draft = { on: boolean; symbol: string; quantity: string; cost: string; value: string };

function ImportModal({ found, existing, onClose }: { found: Found; existing: Holding[]; onClose: () => void }) {
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    found.rows.map((f) => ({ on: true, symbol: f.symbol, quantity: f.quantity?.toString() ?? "", cost: f.avg_cost?.toString() ?? "", value: f.snapshot_value?.toString() ?? "" })),
  );
  const patch = (i: number, p: Partial<Draft>) => setDrafts((d) => d.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const parsed = drafts.map((d) => {
    const symbol = d.symbol.trim().toUpperCase();
    const quantity = d.quantity.trim() ? num(d.quantity) : null;
    const value = (isFund(symbol) || symbol.endsWith(".IS")) && d.value.trim() ? num(d.value) : null;
    const cost = d.cost.trim() ? num(d.cost) : null;
    const ok = validDraft(symbol, quantity, cost, value);
    return { symbol, quantity, cost, value, ok, match: existing.find((h) => h.symbol === symbol) };
  });
  const chosen = drafts.flatMap((d, i) => (d.on && parsed[i].ok ? [parsed[i]] : []));

  async function save() {
    if (!chosen.length) return;
    onClose();
    let added = 0;
    let updated = 0;
    const seen = new Set<string>();
    for (const c of chosen) {
      if (seen.has(c.symbol)) continue;
      seen.add(c.symbol);
      if (c.match) {
        if (await updateRow("holdings", c.match.id, { quantity: c.quantity ?? c.match.quantity, avg_cost: c.cost ?? c.match.avg_cost, snapshot_value: c.value ?? c.match.snapshot_value })) updated++;
      } else if (await insertRow("holdings", { symbol: c.symbol, quantity: c.quantity, avg_cost: c.cost, snapshot_value: c.value, name: "" })) added++;
    }
    const parts = [added && `${added} varlık eklendi`, updated && `${updated} varlık güncellendi`].filter(Boolean);
    toast(parts.length ? parts.join(", ") : "Varlık eklenemedi", parts.length ? "success" : "error");
  }

  return (
    <Modal
      open
      onClose={onClose}
      title="Bulunan hisseler ve fonlar"
      footer={
        <>
          <Button onClick={onClose}>Vazgeç</Button>
          <Button variant="primary" onClick={save} disabled={!chosen.length}>
            Seçilenleri ekle ({chosen.length})
          </Button>
        </>
      }
    >
      <p className="text-[13px] text-muted">Sembolleri ve tutarları kaydetmeden önce kontrol et. Adet görünmediğinde, toplam değer ve birim fiyat varsa adet hesaplanır.</p>
      <ul className="space-y-3">
        {drafts.map((d, i) => (
          <li key={i} className={cx("rounded-xl border border-line bg-surface-2 p-3", !d.on && "opacity-60")}>
            <div className="flex items-center gap-3">
              <input type="checkbox" checked={d.on} onChange={(e) => patch(i, { on: e.target.checked })} aria-label="Seç" className="size-5 shrink-0 accent-accent" />
              <Input value={d.symbol} onChange={(e) => patch(i, { symbol: e.target.value.toUpperCase() })} aria-label="Sembol" autoCapitalize="characters" autoCorrect="off" spellCheck={false} className="min-w-0 flex-1 bg-surface font-semibold" />
            </div>
            <div className="mt-2 grid grid-cols-2 gap-2 pl-8">
              <Field label="Adet">
                <Input inputMode="decimal" value={d.quantity} onChange={(e) => patch(i, { quantity: e.target.value })} className="bg-surface" />
              </Field>
              <Field label="Ort. maliyet">
                <Input inputMode="decimal" value={d.cost} onChange={(e) => patch(i, { cost: e.target.value })} placeholder="—" className="bg-surface" />
              </Field>
            </div>
            {(isFund(parsed[i].symbol) || parsed[i].symbol.endsWith(".IS")) && <div className="mt-2 pl-8">
              <Field label="Aktarılan değer (TL)">
                <Input inputMode="decimal" value={d.value} onChange={(e) => patch(i, { value: e.target.value })} className="bg-surface" />
              </Field>
            </div>}
            {parsed[i].match && <p className="mt-2 pl-8 text-xs text-warn">Portföyde var. Girilen bilgiler güncellenecek.</p>}
            {!parsed[i].ok && d.on && <p className="mt-2 pl-8 text-xs text-danger">Sembol, adet veya değer geçersiz</p>}
          </li>
        ))}
      </ul>
      <p className="text-xs text-faint">{found.local ? "Yedek tarama cihazında yapıldı." : "Görsel Groq ile okundu."} Aktarılan değer, ekran görüntüsündeki tutardır.</p>
    </Modal>
  );
}
