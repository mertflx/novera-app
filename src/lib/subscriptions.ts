// Abonelik hesapları: sıradaki yenilenme, TL karşılığı ve toplamlar (saf; ekran ve MCP ortak kullanır).
import { addDays, dayDiff } from "./capture/time.ts";
import type { Subscription, SubscriptionCycle } from "./types";

/** months: dönem kaç ay (haftalıkta 0); perYear: yılda kaç ödeme */
export const CYCLES: Record<SubscriptionCycle, { label: string; short: string; months: number; perYear: number }> = {
  weekly: { label: "Haftalık", short: "hafta", months: 0, perYear: 52 },
  monthly: { label: "Aylık", short: "ay", months: 1, perYear: 12 },
  quarterly: { label: "3 aylık", short: "3 ay", months: 3, perYear: 4 },
  semiannual: { label: "6 aylık", short: "6 ay", months: 6, perYear: 2 },
  yearly: { label: "Yıllık", short: "yıl", months: 12, perYear: 1 },
};

/** Tarihe ay ekler; ayın o günü yoksa son güne iner (31 Oca + 1 ay = 28 Şub) */
function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const last = new Date(Date.UTC(y, m + months, 0)).getUTCDate();
  return new Date(Date.UTC(y, m - 1 + months, Math.min(d, last))).toISOString().slice(0, 10);
}

/** Başlangıçtan sonraki n'inci ödeme. Hep ilk tarihten sayılır ki 31'inde başlayan 28'ine kaymasın. */
const nth = (anchor: string, cycle: SubscriptionCycle, n: number) =>
  cycle === "weekly" ? addDays(anchor, n * 7) : addMonths(anchor, n * CYCLES[cycle].months);

/** from (dahil) ile to (hariç) arasındaki ödeme tarihleri */
export function renewalsBetween(anchor: string, cycle: SubscriptionCycle, from: string, to: string): string[] {
  const step = cycle === "weekly" ? 7 : CYCLES[cycle].months * 31;
  // 31 günlük ay varsayımı sayıyı asla aşmaz; kalan birkaç adım döngüde tamamlanır
  let n = Math.max(0, Math.floor(dayDiff(anchor, from) / step));
  while (nth(anchor, cycle, n) < from) n++;
  const out: string[] = [];
  for (let date = nth(anchor, cycle, n); date < to; date = nth(anchor, cycle, ++n)) out.push(date);
  return out;
}

/** Bugün ya da sonrasındaki ilk ödeme (YYYY-MM-DD). Kayıtlı tarih geçtiyse dönem kadar ilerletilir. */
export function nextRenewal(anchor: string, cycle: SubscriptionCycle, today: string): string {
  return anchor >= today ? anchor : renewalsBetween(anchor, cycle, today, addDays(today, 367))[0];
}

/** 1 birim dövizin TL karşılığı, ör. { USD: 43.1 } */
export type Rates = Record<string, number>;

/** Yahoo kur sembolü: USD → USDTRY=X */
export const rateSymbol = (currency: string) => `${currency}TRY=X`;

/** Kuru gereken para birimleri */
export const foreignCurrencies = (subs: Pick<Subscription, "currency">[]) => [...new Set(subs.map((s) => s.currency))].filter((c) => c !== "TRY").sort();

/** TL karşılığı; kur bilinmiyorsa null */
export const toTry = (amount: number, currency: string, rates: Rates): number | null =>
  currency === "TRY" ? amount : rates[currency] ? amount * rates[currency] : null;

export type SubscriptionTotals = {
  /** Aylığa bölünmüş toplam (yıllıklar 12'ye bölünür), TL */
  monthly: number;
  yearly: number;
  /** Bugünden başlayarak 30 günde gerçekten çekilecek tutar, TL */
  next30: number;
  /** Kuru alınamadığı için toplamlara katılmayan para birimleri */
  missing: string[];
};

/** Yalnızca etkin abonelikler sayılır. */
export function subscriptionTotals(subs: Subscription[], rates: Rates, today: string): SubscriptionTotals {
  const totals: SubscriptionTotals = { monthly: 0, yearly: 0, next30: 0, missing: [] };
  for (const s of subs) {
    if (!s.active) continue;
    const amount = toTry(s.amount, s.currency, rates);
    if (amount === null) {
      if (!totals.missing.includes(s.currency)) totals.missing.push(s.currency);
      continue;
    }
    totals.yearly += amount * CYCLES[s.cycle].perYear;
    totals.next30 += amount * renewalsBetween(s.renews_on, s.cycle, today, addDays(today, 30)).length;
  }
  totals.monthly = totals.yearly / 12;
  return totals;
}

/** Bilinen hizmetler: adres verilmediğinde logo bu siteden alınır. Uzun adlar önce gelir (YouTube Music, YouTube). */
const SERVICES: [pattern: RegExp, site: string][] = [
  [/netflix/, "netflix.com"],
  [/spotify/, "spotify.com"],
  [/youtube music/, "music.youtube.com"],
  [/youtube/, "youtube.com"],
  [/disney/, "disneyplus.com"],
  [/prime video|amazon|prime/, "amazon.com.tr"],
  [/blutv|hbo|^max$/, "hbomax.com"],
  [/exxen/, "exxen.com"],
  [/\bgain\b/, "gain.tv"],
  [/tod\b|bein/, "todtv.com.tr"],
  [/mubi/, "mubi.com"],
  [/icloud/, "icloud.com"],
  [/apple/, "apple.com"],
  [/chatgpt|openai/, "chatgpt.com"],
  [/claude|anthropic/, "claude.ai"],
  [/gemini|google one|google/, "one.google.com"],
  [/copilot|github/, "github.com"],
  [/cursor/, "cursor.com"],
  [/midjourney/, "midjourney.com"],
  [/perplexity/, "perplexity.ai"],
  [/notion/, "notion.com"],
  [/figma/, "figma.com"],
  [/canva/, "canva.com"],
  [/adobe|photoshop/, "adobe.com"],
  [/microsoft|office|onedrive/, "microsoft.com"],
  [/xbox|game pass/, "xbox.com"],
  [/playstation|ps plus|psn/, "playstation.com"],
  [/discord/, "discord.com"],
  [/duolingo/, "duolingo.com"],
  [/dropbox/, "dropbox.com"],
  [/vercel/, "vercel.com"],
  [/supabase/, "supabase.com"],
  [/telegram/, "telegram.org"],
  [/linkedin/, "linkedin.com"],
  [/nordvpn/, "nordvpn.com"],
  [/turkcell/, "turkcell.com.tr"],
  [/vodafone/, "vodafone.com.tr"],
  [/türk telekom|turk telekom/, "turktelekom.com.tr"],
];

/** Addan hizmetin sitesini tahmin eder ("Spotify Aile" → https://spotify.com/); bilinmiyorsa null */
export function guessSite(name: string): string | null {
  // toLowerCase: "NETFLIX" Türkçe kuralla "netflıx" olurdu
  const key = name.toLowerCase();
  const site = SERVICES.find(([pattern]) => pattern.test(key))?.[1];
  return site ? `https://${site}/` : null;
}
