// Hisse fiyatları (Yahoo Finance, ~15 dk gecikmeli olabilir). Yalnızca sunucuda kullanılır (quotes API ve MCP).
import type { Quote } from "./types";

/** 7 gün önceki ya da ondan önceki son işlem gününün kapanışı (haftalık kazanç/kayıp için). */
async function fetchWeekAgoClose(symbol: string): Promise<number | null> {
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1mo&interval=1d`,
      { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(6000) },
    );
    if (!res.ok) return null;
    const result = (await res.json())?.chart?.result?.[0];
    const stamps: unknown = result?.timestamp;
    const closes: unknown = result?.indicators?.quote?.[0]?.close;
    if (!Array.isArray(stamps) || !Array.isArray(closes)) return null;
    const cutoff = Date.now() / 1000 - 7 * 86_400;
    let found: number | null = null;
    stamps.forEach((t, i) => {
      const c = closes[i];
      if (typeof t === "number" && t <= cutoff && typeof c === "number") found = c;
    });
    return found;
  } catch {
    return null;
  }
}

export async function fetchQuote(symbol: string): Promise<Quote | null> {
  const week = fetchWeekAgoClose(symbol);
  try {
    const res = await fetch(
      `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=1d&interval=1d`,
      { headers: { "User-Agent": "Mozilla/5.0" }, cache: "no-store", signal: AbortSignal.timeout(6000) },
    );
    if (!res.ok) return null;
    const meta = (await res.json())?.chart?.result?.[0]?.meta;
    if (typeof meta?.regularMarketPrice !== "number") return null;
    return {
      symbol,
      name: meta.shortName ?? meta.longName ?? symbol,
      price: meta.regularMarketPrice,
      previousClose: meta.chartPreviousClose ?? meta.previousClose ?? meta.regularMarketPrice,
      currency: meta.currency ?? "",
      weekAgoClose: await week,
    };
  } catch {
    return null;
  }
}

/** Fiyatı alınamayan semboller sonuçta yer almaz. */
export const fetchQuotes = async (symbols: string[]) =>
  (await Promise.all(symbols.map(fetchQuote))).filter((q): q is Quote => q !== null);
