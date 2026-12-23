// Birleşik ajanda: etkinlik, görev, ders, sınav ve doğum günlerini tek zaman çizgisinde toplar.
// Saf işlev: Ajanda sayfası, ana ekran, widget, televizyon ve MCP aynı sonucu kullanır.
import { addDays, dayDiff, fromWall, NO_TIME, toWall, weekday } from "./capture/time.ts";
import type { Birthday, CalendarEvent, Exam, Lesson, Task } from "./types";

export type AgendaKind = "event" | "task" | "lesson" | "exam" | "birthday";

export type AgendaItem = {
  /** Tekrar eden satırlarda da benzersiz */
  key: string;
  id: string;
  kind: AgendaKind;
  title: string;
  /** Kullanıcının saat diliminde YYYY-MM-DD */
  date: string;
  start: string; // ISO
  end: string | null;
  /** Saati olmayan kayıt (tarihli görev, saatsiz sınav, doğum günü) */
  allDay: boolean;
  location: string;
  projectId: string | null;
  href: string;
  /** Tamamlandı olarak işaretlenen etkinlik */
  done?: boolean;
};

export type AgendaSource = {
  events: (Pick<CalendarEvent, "id" | "title" | "starts_at" | "ends_at" | "location" | "project_id"> & { completed_at?: string | null })[];
  tasks: Pick<Task, "id" | "title" | "due_at" | "status" | "location" | "project_id">[];
  /** Yalnızca ana programın dersleri */
  lessons: Lesson[];
  exams: Exam[];
  birthdays: Birthday[];
};

/** `from` gününden başlayarak `days` günlük ajanda; güne ve saate göre sıralı, saatsizler günün başında. */
export function buildAgenda(src: AgendaSource, from: string, days: number, tz: string): AgendaItem[] {
  const out: AgendaItem[] = [];
  const last = addDays(from, days - 1);
  const inRange = (d: string) => d >= from && d <= last;

  for (const e of src.events) {
    const date = toWall(e.starts_at, tz).date;
    const endDate = toWall(e.ends_at, tz).date;
    // Dün başlayıp bugüne sarkan etkinlik bugünün altında görünür
    const shown = date < from && endDate >= from ? from : date;
    if (inRange(shown)) out.push({ key: `event:${e.id}`, id: e.id, kind: "event", title: e.title, date: shown, start: e.starts_at, end: e.ends_at, allDay: false, location: e.location, projectId: e.project_id, href: `/ajanda?etkinlik=${e.id}`, done: !!e.completed_at });
  }
  for (const t of src.tasks) {
    if (!t.due_at || t.status === "done") continue;
    const w = toWall(t.due_at, tz);
    if (inRange(w.date)) out.push({ key: `task:${t.id}`, id: t.id, kind: "task", title: t.title, date: w.date, start: t.due_at, end: null, allDay: w.time === NO_TIME, location: t.location, projectId: t.project_id, href: `/gorevler?gorev=${t.id}` });
  }
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    for (const l of src.lessons) {
      if (l.day !== weekday(date)) continue;
      out.push({ key: `lesson:${l.id}:${date}`, id: l.id, kind: "lesson", title: l.title, date, start: fromWall(date, l.start_time.slice(0, 5), tz), end: fromWall(date, l.end_time.slice(0, 5), tz), allDay: false, location: l.room, projectId: null, href: "/dersler" });
    }
  }
  for (const x of src.exams) {
    if (!inRange(x.exam_date)) continue;
    out.push({ key: `exam:${x.id}`, id: x.id, kind: "exam", title: x.title, date: x.exam_date, start: fromWall(x.exam_date, (x.start_time ?? "00:00").slice(0, 5), tz), end: x.end_time ? fromWall(x.exam_date, x.end_time.slice(0, 5), tz) : null, allDay: !x.start_time, location: x.room, projectId: null, href: "/sinavlar" });
  }
  const year = Number(from.slice(0, 4));
  for (const b of src.birthdays) {
    for (const y of [year, year + 1]) {
      const date = `${y}-${String(b.month).padStart(2, "0")}-${String(b.day).padStart(2, "0")}`;
      if (inRange(date)) out.push({ key: `birthday:${b.id}:${y}`, id: b.id, kind: "birthday", title: `${b.name} doğum günü`, date, start: fromWall(date, "00:00", tz), end: null, allDay: true, location: "", projectId: null, href: "/dogum-gunleri" });
    }
  }
  return out.sort((a, b) => dayDiff(b.date, a.date) || Number(b.allDay) - Number(a.allDay) || a.start.localeCompare(b.start));
}

/** Süren ya da sıradaki saatli kayıt (ana ekran, widget ve televizyonun üst satırı). Görevler sayılmaz. */
export function nextUp(items: AgendaItem[], now: Date): AgendaItem | null {
  const iso = now.toISOString();
  return items.find((i) => !i.allDay && !i.done && i.kind !== "task" && (i.end ?? i.start) > iso) ?? null;
}

/** Sıradaki ders ve aynı gün ondan sonra kalan dersler (ilki `next`); sıradaki ders değilse boş. */
export function lessonsWith(items: AgendaItem[], next: AgendaItem | null): AgendaItem[] {
  if (next?.kind !== "lesson") return [];
  return items.filter((i) => i.kind === "lesson" && i.date === next.date && i.start >= next.start);
}

const SCHOOL_NAMES = new Set(["üniversite", "ders", "dersler", "okul"]);

/** Ders ve sınavların ait sayıldığı okul projesi; birden fazlaysa logolu olan. */
export function schoolProject<P extends { name: string; logo: string | null }>(projects: P[]): P | undefined {
  const school = projects.filter((p) => SCHOOL_NAMES.has(p.name.trim().toLocaleLowerCase("tr-TR")));
  return school.find((p) => p.logo) ?? school[0];
}
