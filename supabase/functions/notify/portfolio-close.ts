import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

export type Outgoing = { user_id: string; title: string; body: string; url: string; tag: string };
type Holding = { user_id: string; symbol: string; quantity: number };
type Chart = {
  meta: {
    currency?: string;
    exchangeTimezoneName?: string;
    regularMarketTime?: number;
    regularMarketPrice?: number;
    currentTradingPeriod?: { regular?: { end: number } };
  };
  timestamp?: number[];
  indicators?: { quote?: { close?: (number | null)[] }[] };
};

const markets = [
  { key: "bist", label: "BIST", benchmark: "XU100.IS", tz: "Europe/Istanbul", currency: "TRY", earliest: 12 * 60 + 55, standard: 18 * 60 + 10 },
  { key: "us", label: "ABD borsası", benchmark: "SPY", tz: "America/New_York", currency: "USD", earliest: 13 * 60 + 15, standard: 16 * 60 },
] as const;

function localTime(tz: string, date: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return { day: `${get("year")}-${get("month")}-${get("day")}`, minute: Number(get("hour")) * 60 + Number(get("minute")) };
}

async function fetchChart(symbol: string): Promise<Chart | null> {
  try {
    const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5d&interval=1d`;
    const res = await fetch(url, { headers: { "User-Agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    return (await res.json())?.chart?.result?.[0] ?? null;
  } catch {
    return null;
  }
}

export function closingPrices(chart: Chart | null, day: string, tz: string, currency: string) {
  if (!chart?.meta || chart.meta.exchangeTimezoneName !== tz || chart.meta.currency !== currency) return null;
  const tradeTime = chart.meta.regularMarketTime;
  if (!tradeTime || localTime(tz, new Date(tradeTime * 1000)).day !== day) return null;
  const closes = chart.indicators?.quote?.[0]?.close ?? [];
  let today = chart.meta.regularMarketPrice;
  let prior: number | undefined;
  for (const [i, ts] of (chart.timestamp ?? []).entries()) {
    const price = closes[i];
    if (typeof price !== "number" || !Number.isFinite(price) || price <= 0) continue;
    const barDay = localTime(tz, new Date(ts * 1000)).day;
    if (barDay === day) today = price;
    if (barDay < day) prior = price;
  }
  return today && Number.isFinite(today) && today > 0 && prior ? { today, prior } : null;
}

export async function portfolioCloseNotifications(db: SupabaseClient, now = new Date()): Promise<Outgoing[]> {
  const all = await Promise.allSettled(markets.map(async (market): Promise<Outgoing[]> => {
    const { day, minute } = localTime(market.tz, now);
    const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
    if (weekday === 0 || weekday === 6 || minute < market.earliest || minute > market.standard + 120) return [];

    const params = { market: market.key, session_date: day };
    const { data, error } = await db.rpc("portfolio_close_candidates", params);
    if (error) throw error;
    const holdings = (data ?? []) as Holding[];
    if (!holdings.length) return [];

    const index = await fetchChart(market.benchmark);
    if (!closingPrices(index, day, market.tz, market.currency)) return [];
    const end = index?.meta.currentTradingPeriod?.regular?.end;
    const period = end ? localTime(market.tz, new Date(end * 1000)) : null;
    // Yahoo can already report the following day's session. Wait for the ordinary close in that case.
    const close = period?.day === day
      ? Math.max(market.key === "bist" && period.minute >= 18 * 60 ? market.standard : 0, period.minute)
      : market.standard;
    if (minute < close + 15) return [];

    const quotes = new Map<string, ReturnType<typeof closingPrices>>();
    const symbols = [...new Set(holdings.map((h) => h.symbol))];
    for (let i = 0; i < symbols.length; i += 15) {
      await Promise.all(symbols.slice(i, i + 15).map(async (symbol) => {
        quotes.set(symbol, closingPrices(await fetchChart(symbol), day, market.tz, market.currency));
      }));
    }
    const totals = new Map<string, { prior: number; delta: number; missing: number }>();
    for (const h of holdings) {
      const total = totals.get(h.user_id) ?? { prior: 0, delta: 0, missing: 0 };
      const quote = quotes.get(h.symbol);
      if (quote && Number(h.quantity) > 0) {
        total.prior += quote.prior * Number(h.quantity);
        total.delta += (quote.today - quote.prior) * Number(h.quantity);
      } else {
        total.missing++;
      }
      totals.set(h.user_id, total);
    }
    const recipients = [...totals].filter(([, t]) => t.prior > 0 && (!t.missing || minute >= close + 45)).map(([id]) => id);
    if (!recipients.length) return [];

    const { data: claimed, error: claimError } = await db.rpc("claim_portfolio_close", { ...params, recipients });
    if (claimError) throw claimError;
    const amount = new Intl.NumberFormat("tr-TR", { style: "currency", currency: market.currency, signDisplay: "exceptZero" });
    const percent = new Intl.NumberFormat("tr-TR", { style: "percent", maximumFractionDigits: 2, signDisplay: "exceptZero" });
    return ((claimed ?? []) as string[]).map((user_id) => {
      const { prior, delta, missing } = totals.get(user_id)!;
      return {
        user_id,
        title: `${market.label} kapanışı`,
        body: `Günlük kâr/zarar ${amount.format(delta)} (${percent.format(delta / prior)}).${missing ? ` ${missing} pozisyonun kapanış fiyatı alınamadı.` : ""}`,
        url: "/portfoy",
        tag: `close:${market.key}:${day}`,
      };
    });
  }));
  return all.flatMap((result, i) => {
    if (result.status === "fulfilled") return result.value;
    console.error(`Closing summary failed for ${markets[i].key}`, result.reason);
    return [];
  });
}
