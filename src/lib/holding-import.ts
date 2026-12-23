export const HOLDING_SYMBOL = /^[A-Z0-9.\-=^]{1,15}$/;
export const isFund = (symbol: string) => symbol.startsWith("FON.");
export const displaySymbol = (symbol: string) => symbol.replace(/^FON\.|\.IS$/g, "");

export type HoldingDraft = {
  symbol: string;
  quantity: number | null;
  avg_cost: number | null;
  snapshot_value: number | null;
};

export type ReadHolding = {
  symbol?: unknown;
  price?: unknown;
  value?: unknown;
  quantity?: unknown;
  avg_cost?: unknown;
  market?: unknown;
};

export function readNumber(value: unknown): number | null {
  if (typeof value !== "number" && typeof value !== "string") return null;
  let s = String(value).trim().replace(/^[₺$]\s*|\s*(?:TL|TRY|USD)$/gi, "").replace(/\s/g, "");
  if (s.includes(",") && s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
  else if (s.includes(",")) s = s.replace(/,/g, "");
  if (!/^\d+(?:\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? n : null;
}

export function normaliseHoldings(rows: ReadHolding[]): HoldingDraft[] {
  const out = new Map<string, HoldingDraft>();
  for (const row of rows) {
    if (typeof row?.symbol !== "string") continue;
    let symbol = row.symbol.trim().toUpperCase();
    const market = typeof row.market === "string" ? row.market.toUpperCase() : "";
    if (["TL", "TRY", "USD", "EUR", "NAKIT"].includes(symbol)) continue;
    if (market === "FUND") {
      symbol = `FON.${symbol.replace(/^FON\.|\.IS$/g, "")}`;
      if (!/^FON\.[A-Z0-9]{3}$/.test(symbol)) continue;
    } else if (market === "BIST" && !symbol.endsWith(".IS")) {
      symbol += ".IS";
    }
    if (!HOLDING_SYMBOL.test(symbol)) continue;

    const price = readNumber(row.price);
    const value = readNumber(row.value);
    let quantity = readNumber(row.quantity);
    if (quantity === null && price && value) {
      const ratio = value / price;
      const rounded = Math.round(ratio);
      quantity = !isFund(symbol) && market === "BIST" && rounded > 0 && Math.abs(ratio - rounded) / rounded <= 0.01
        ? rounded
        : Math.round(ratio * 10000) / 10000;
      if (!Number.isFinite(quantity) || quantity <= 0) quantity = null;
    }
    const snapshot_value = isFund(symbol) || symbol.endsWith(".IS") ? value : null;
    if (quantity === null && snapshot_value === null) continue;
    out.set(symbol, { symbol, quantity, avg_cost: readNumber(row.avg_cost), snapshot_value });
  }
  return [...out.values()].slice(0, 60);
}
