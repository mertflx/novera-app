import type { ExamKind } from "./types";

export type ExamDraft = { title: string; exam_date: string; start_time: string | null; end_time: string | null; room: string; kind: ExamKind };

const KINDS: ExamKind[] = ["vize", "final", "butunleme", "quiz", "diger"];

function validDate(v: unknown): string | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
}

function validTime(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const m = v.trim().match(/^(\d{1,2})[:.](\d{2})$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  return h < 24 && min < 60 ? `${String(h).padStart(2, "0")}:${m[2]}` : null;
}

/** Modelden gelen satırları doğrular; geçersiz tarihli veya adsız satırları atar. Saatler "HH:MM". */
export function normaliseExams(rows: unknown[]): ExamDraft[] {
  const out: ExamDraft[] = [];
  const seen = new Set<string>();
  for (const r of rows) {
    if (!r || typeof r !== "object") continue;
    const row = r as Record<string, unknown>;
    const title = typeof row.title === "string" ? row.title.trim().replace(/\s+/g, " ").slice(0, 120) : "";
    const exam_date = validDate(row.date);
    if (!title || !exam_date) continue;
    const start_time = validTime(row.start);
    let end_time = validTime(row.end);
    if (!start_time) end_time = null;
    if (start_time && end_time && end_time <= start_time) end_time = null;
    const kind = KINDS.includes(row.kind as ExamKind) ? (row.kind as ExamKind) : "diger";
    const room = typeof row.room === "string" ? row.room.trim().slice(0, 80) : "";
    const key = `${title}|${exam_date}|${start_time}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ title, exam_date, start_time, end_time, room, kind });
    if (out.length >= 80) break;
  }
  return out;
}
