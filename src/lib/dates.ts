import type { Birthday, Lesson } from "./types";

export const DAY_NAMES = ["Pazartesi", "Salı", "Çarşamba", "Perşembe", "Cuma", "Cumartesi", "Pazar"];
export const MONTH_NAMES = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

/** 1 = Pazartesi … 7 = Pazar */
export const isoDay = (d: Date) => ((d.getDay() + 6) % 7) + 1;
export const hhmm = (t: string) => t.slice(0, 5);
export const toMinutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
export const daysBetween = (a: Date, b: Date) => Math.round((startOfDay(b).getTime() - startOfDay(a).getTime()) / 86400000);

export function greeting(now: Date) {
  const h = now.getHours();
  if (h < 5) return "İyi geceler";
  if (h < 12) return "Günaydın";
  if (h < 18) return "İyi günler";
  return "İyi akşamlar";
}

/** "2 sa 15 dk", "40 dk", "3 gün" */
export function duration(minutes: number) {
  const m = Math.max(0, Math.round(minutes));
  if (m < 60) return `${m} dk`;
  if (m < 60 * 24) {
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} sa ${r} dk` : `${h} sa`;
  }
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return h ? `${d} gün ${h} sa` : `${d} gün`;
}

export function relativeDay(offset: number, date: Date) {
  if (offset === 0) return "Bugün";
  if (offset === 1) return "Yarın";
  return DAY_NAMES[isoDay(date) - 1];
}

export type LessonSlot = { lesson: Lesson; offset: number; date: Date; ongoing: boolean; minutesUntil: number };

/** Şu an süren ve sıradaki dersleri (en yakından uzağa) döndürür. */
export function upcomingLessons(lessons: Lesson[], now: Date, limit = 3): LessonSlot[] {
  const out: LessonSlot[] = [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  for (let offset = 0; offset < 8 && out.length < limit; offset++) {
    const date = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
    const day = isoDay(date);
    const todays = lessons.filter((l) => l.day === day).sort((a, b) => a.start_time.localeCompare(b.start_time));
    for (const lesson of todays) {
      const start = toMinutes(lesson.start_time);
      const end = toMinutes(lesson.end_time);
      if (offset === 0 && end <= nowMin) continue;
      if (offset === 7 && start >= nowMin) continue; // aynı dersi iki kez gösterme
      const ongoing = offset === 0 && start <= nowMin;
      out.push({ lesson, offset, date, ongoing, minutesUntil: ongoing ? end - nowMin : offset * 1440 + start - nowMin });
      if (out.length >= limit) break;
    }
  }
  return out;
}

export type BirthdaySlot = { birthday: Birthday; date: Date; daysLeft: number; turns: number | null };

export function upcomingBirthdays(list: Birthday[], now: Date): BirthdaySlot[] {
  const today = startOfDay(now);
  return list
    .map((birthday) => {
      let date = new Date(today.getFullYear(), birthday.month - 1, birthday.day);
      if (date < today) date = new Date(today.getFullYear() + 1, birthday.month - 1, birthday.day);
      return {
        birthday,
        date,
        daysLeft: daysBetween(today, date),
        turns: birthday.year ? date.getFullYear() - birthday.year : null,
      };
    })
    .sort((a, b) => a.daysLeft - b.daysLeft);
}

export function daysLeftLabel(days: number) {
  if (days === 0) return "Bugün";
  if (days === 1) return "Yarın";
  return `${days} gün`;
}

/** Görev bitiş tarihi için kısa, göreli etiket. */
export function dueLabel(iso: string, now: Date): { text: string; tone: "danger" | "warn" | "muted" } {
  const due = new Date(iso);
  const diffMin = (due.getTime() - now.getTime()) / 60000;
  const time = due.toLocaleTimeString("tr-TR", { hour: "2-digit", minute: "2-digit" });
  const days = daysBetween(now, due);
  if (diffMin < 0) return { text: days === 0 ? `Gecikti · ${time}` : `${Math.abs(days)} gün gecikti`, tone: "danger" };
  if (days === 0) return { text: `Bugün ${time}`, tone: "warn" };
  if (days === 1) return { text: `Yarın ${time}`, tone: "warn" };
  if (days < 7) return { text: `${DAY_NAMES[isoDay(due) - 1]} ${time}`, tone: "muted" };
  return { text: due.toLocaleDateString("tr-TR", { day: "numeric", month: "short" }), tone: "muted" };
}

/** <input type="datetime-local"> ile ISO arasında dönüşüm (yerel saat). */
export function toLocalInput(iso: string | null) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export const fromLocalInput = (v: string) => (v ? new Date(v).toISOString() : null);

export function timeAgo(iso: string, now: Date) {
  const min = (now.getTime() - new Date(iso).getTime()) / 60000;
  if (min < 1) return "az önce";
  if (min < 60) return `${Math.floor(min)} dk önce`;
  if (min < 1440) return `${Math.floor(min / 60)} sa önce`;
  if (min < 1440 * 7) return `${Math.floor(min / 1440)} gün önce`;
  return new Date(iso).toLocaleDateString("tr-TR", { day: "numeric", month: "short" });
}

const LESSON_COLORS = ["#A78BFA", "#60A5FA", "#34D399", "#FBBF24", "#F472B6", "#FB923C", "#22D3EE", "#F87171", "#A3E635", "#818CF8"];

/** Ders adından kararlı bir renk üretir: aynı ders her gün aynı rengi alır. */
export function lessonColor(title: string): string {
  const key = title.trim().toLocaleLowerCase("tr");
  let h = 5381;
  for (let i = 0; i < key.length; i++) h = ((h << 5) + h + key.charCodeAt(i)) >>> 0;
  return LESSON_COLORS[h % LESSON_COLORS.length];
}

// Her burç için bitiş günü: [ay, o ayın son günü, burç adı, sembol] — o güne kadar bu burç geçerli
const ZODIAC: [number, number, string, string][] = [
  [1, 19, "Oğlak", "♑"], [2, 18, "Kova", "♒"], [3, 20, "Balık", "♓"], [4, 19, "Koç", "♈"],
  [5, 20, "Boğa", "♉"], [6, 20, "İkizler", "♊"], [7, 22, "Yengeç", "♋"], [8, 22, "Aslan", "♌"],
  [9, 22, "Başak", "♍"], [10, 22, "Terazi", "♎"], [11, 21, "Akrep", "♏"], [12, 21, "Yay", "♐"],
];

/** Batı burcu (Türkçe ad + sembol). U+FE0E: iOS'ta renkli emoji yerine düz metin sembolü. */
export function zodiac(month: number, day: number): { name: string; symbol: string } {
  const [, lastDay, name, symbol] = ZODIAC[month - 1];
  if (day <= lastDay) return { name, symbol: `${symbol}\uFE0E` };
  const [, , nextName, nextSymbol] = ZODIAC[month % 12];
  return { name: nextName, symbol: `${nextSymbol}\uFE0E` };
}
