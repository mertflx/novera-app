import { isFund } from "./holding-import";
import type { Holding, Quote } from "./types";

/** value: hisseler + fonların kayıtlı değeri + nakit; quotedValue: fiyatı alınan hisseler. */
export type PortfolioTotal = { currency: string; value: number; quotedValue: number; dayChange: number; weekChange: number; dayKnown: boolean; weekKnown: boolean; cost: number | null; snapshotValue: number; cash: number; unpriced: number };

/** Para birimi başına toplam değer, günlük değişim ve (maliyet girildiyse) maliyet. */
export function portfolioTotals(holdings: Holding[], quotes: Record<string, Quote>, cashTry: number | null = null): PortfolioTotal[] {
  const map = new Map<string, PortfolioTotal>();
  const total = (currency: string) => {
    let t = map.get(currency);
    if (!t) {
      t = { currency, value: 0, quotedValue: 0, dayChange: 0, weekChange: 0, dayKnown: true, weekKnown: true, cost: 0, snapshotValue: 0, cash: 0, unpriced: 0 };
      map.set(currency, t);
    }
    return t;
  };
  for (const h of holdings) {
    const fund = isFund(h.symbol);
    const q = fund ? undefined : quotes[h.symbol];
    if (q && h.quantity !== null && Number.isFinite(q.price) && q.price > 0) {
      const t = total(q.currency);
      const value = q.price * h.quantity;
      t.value += value;
      t.quotedValue += value;
      if (Number.isFinite(q.previousClose) && q.previousClose > 0) {
        t.dayChange += (q.price - q.previousClose) * h.quantity;
      } else t.dayKnown = false;
      if (q.weekAgoClose == null || q.weekAgoClose <= 0) t.weekKnown = false;
      else t.weekChange += (q.price - q.weekAgoClose) * h.quantity;
      t.cost = t.cost === null || h.avg_cost === null ? null : t.cost + h.avg_cost * h.quantity;
    } else {
      // Kaydedilen değerler sadece TL cinsinden olduğu belli olan fon/BIST kayıtları için kullanılabilir.
      const t = total(q?.currency ?? (fund || h.symbol.endsWith(".IS") ? "TRY" : "USD"));
      if ((fund || h.symbol.endsWith(".IS")) && h.snapshot_value !== null && Number.isFinite(h.snapshot_value)) {
        t.value += h.snapshot_value;
        t.snapshotValue += h.snapshot_value;
      } else t.unpriced++;
    }
  }
  if (cashTry !== null && Number.isFinite(cashTry) && cashTry >= 0) {
    const t = total("TRY");
    t.value += cashTry;
    t.cash = cashTry;
  }
  return [...map.values()].map((t) => ({ ...t, dayKnown: t.dayKnown && t.quotedValue > 0, weekKnown: t.weekKnown && t.quotedValue > 0 })).sort((a, b) => b.value - a.value);
}

