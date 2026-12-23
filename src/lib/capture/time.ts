// Saat dilimine duyarlı duvar saati yardımcıları. Sunucu UTC'de, telefon Istanbul'da çalışsa da aynı sonucu verir.

export type Wall = { date: string; time: string };

const p2 = (n: number) => String(n).padStart(2, "0");

/** Bir anın verilen saat dilimindeki tarih ve saati. */
export function toWall(at: Date | string, tz: string): Wall {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(new Date(at));
  const get = (t: string) => parts.find((p) => p.type === t)!.value;
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}

/** Duvar saatini mutlak ana (ISO) çevirir. */
export function fromWall(date: string, time: string, tz: string): string {
  const target = Date.parse(`${date}T${time}:00Z`);
  let guess = target;
  // İki adım yaz/kış saati geçişlerini de doğru çözer
  for (let i = 0; i < 2; i++) {
    const w = toWall(new Date(guess), tz);
    guess += target - Date.parse(`${w.date}T${w.time}:00Z`);
  }
  return new Date(guess).toISOString();
}

export function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

/** 1 = Pazartesi … 7 = Pazar */
export const weekday = (date: string) => ((new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7) + 1;

export const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

export const DAYS_TR = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export const MONTHS_TR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];

/** Saati belirtilmemiş görevler günün sonuna (23:59) yazılır; bu saat hiçbir yerde gösterilmez. */
export const NO_TIME = "23:59";

/** "Bugün 15.00", "Yarın", "Cuma 18.00", "15 Oca 09.00", "15 Oca 2028" */
export function whenLabel(iso: string | null, now: Date, tz: string): string {
  if (!iso) return "";
  const w = toWall(iso, tz);
  const today = toWall(now, tz).date;
  const diff = dayDiff(today, w.date);
  const [y, m, d] = w.date.split("-").map(Number);
  const day =
    diff === 0 ? "Bugün" : diff === 1 ? "Yarın" : diff === -1 ? "Dün" : diff > 1 && diff < 7 ? DAYS_TR[weekday(w.date) - 1]
      : `${d} ${MONTHS_TR[m - 1]}${String(y) === today.slice(0, 4) ? "" : ` ${y}`}`;
  return w.time === NO_TIME ? day : `${day} ${w.time.replace(":", ".")}`;
}

export const minutesToTime = (m: number) => `${p2(Math.floor(m / 60) % 24)}:${p2(m % 60)}`;
