"use client";

// Birleşik ajandanın istemci tarafı: tabloları buildAgenda ile birleştirir; renk ve tarih etiketi ortak.
import { useMemo } from "react";
import { buildAgenda, schoolProject, type AgendaItem } from "./agenda";
import { fromWall, NO_TIME, toWall, whenLabel } from "./capture/time";
import { useSettings, useTable } from "./data";
import { lessonColor } from "./dates";
import type { Project } from "./types";

export const DEFAULT_TZ = "Europe/Istanbul";

const NONE: never[] = [];

/** Bugünden (kullanıcının saat diliminde) başlayarak `days` günlük ajanda. */
export function useAgenda(now: Date | null, days: number): { items: AgendaItem[]; loaded: boolean } {
  const { settings, loaded: settingsLoaded } = useSettings();
  const events = useTable("events");
  const tasks = useTable("tasks");
  const schedules = useTable("schedules");
  const lessons = useTable("lessons");
  const exams = useTable("exams");
  const birthdays = useTable("birthdays");
  const projects = useTable("projects");

  const tz = settings?.timezone || DEFAULT_TZ;
  const today = now ? toWall(now, tz).date : null;
  const showExams = !!settings?.show_exams;
  const loaded =
    !!today && settingsLoaded && events.loaded && tasks.loaded && schedules.loaded && lessons.loaded && birthdays.loaded && projects.loaded && (!showExams || exams.loaded);

  const items = useMemo(() => {
    if (!today) return NONE;
    const primary = schedules.rows.find((s) => s.is_primary) ?? schedules.rows[0];
    return buildAgenda(
      {
        events: events.rows,
        tasks: tasks.rows,
        lessons: primary ? lessons.rows.filter((l) => l.schedule_id === primary.id) : NONE,
        exams: showExams ? exams.rows : NONE,
        birthdays: birthdays.rows,
      },
      today,
      days,
      tz,
    );
  }, [today, days, tz, showExams, events.rows, tasks.rows, schedules.rows, lessons.rows, exams.rows, birthdays.rows]);

  return { items, loaded };
}

/** "Bugün 15.00", "Yarın"; saatsiz kayıtta yalnızca gün. */
export const agendaWhen = (item: AgendaItem, now: Date, tz: string) =>
  whenLabel(item.allDay ? fromWall(item.date, NO_TIME, tz) : item.start, now, tz);

/** Tamamlanmış ya da süresi geçmiş saatli kayıt */
export const isPast = (item: AgendaItem, now: Date) => item.done || (!item.allDay && (item.end ?? item.start) <= now.toISOString());

/** Kaydın projesi. Ders ve sınavların proje alanı yoktur; okul projesine (ör. Üniversite) ait sayılırlar. */
export function agendaProject(item: Pick<AgendaItem, "kind" | "projectId">, projects: Project[]): Project | undefined {
  return item.kind === "lesson" || item.kind === "exam" ? schoolProject(projects) : projects.find((p) => p.id === item.projectId);
}

/** Satır işaretinin rengi: önce proje, yoksa türe göre sakin bir renk. */
export function agendaColor(item: AgendaItem, projects: Project[]): string {
  const project = projects.find((p) => p.id === item.projectId);
  if (project) return project.color;
  if (item.kind === "lesson") return lessonColor(item.title);
  if (item.kind === "exam") return "var(--warn)";
  if (item.kind === "birthday") return "var(--info)";
  return item.kind === "event" ? "var(--accent-text)" : "var(--faint)";
}
