// Takvim aboneliği (RFC 5545): etkinlikler ve tarihli açık görevler.
import { addDays, NO_TIME, toWall } from "./capture/time.ts";
import type { CalendarEvent, Task } from "./types";

export type IcsSource = {
  timezone: string;
  events: Pick<CalendarEvent, "id" | "title" | "description" | "location" | "starts_at" | "ends_at" | "remind_at" | "recurrence">[];
  tasks: Pick<Task, "id" | "title" | "description" | "location" | "due_at" | "remind_at" | "status">[];
};

/** Yaz saati uygulaması olmayan sabit dilim; diğerleri UTC yazılır */
const FIXED_ZONE = "Europe/Istanbul";

const escape = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r\n|\r|\n/g, "\\n");

/** Satırı 75 sekizliyi aşmayacak şekilde, karakter ortasından bölmeden katlar. */
function fold(line: string): string {
  let out = "";
  let size = 0;
  for (const ch of line) {
    const bytes = Buffer.byteLength(ch);
    if (size + bytes > 75) {
      out += "\r\n ";
      size = 1;
    }
    out += ch;
    size += bytes;
  }
  return out;
}

const utc = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const day = (date: string) => date.replace(/-/g, "");
const local = (iso: string) => {
  const w = toWall(iso, FIXED_ZONE);
  return `${day(w.date)}T${w.time.replace(":", "")}00`;
};

function alarm(title: string, remind: string, start: string, relative: boolean): string[] {
  // Tekrarlayan kayıtta her yinelemede çalması için başlangıca göre
  const minutes = Math.round((Date.parse(remind) - Date.parse(start)) / 60_000);
  const trigger = relative ? `TRIGGER:${minutes < 0 ? "-" : ""}PT${Math.abs(minutes)}M` : `TRIGGER;VALUE=DATE-TIME:${utc(remind)}`;
  return ["BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${escape(title)}`, trigger, "END:VALARM"];
}

export function buildIcs(src: IcsSource, now: Date): string {
  const stamp = utc(now.toISOString());
  const body: string[] = [];
  let zoned = false;

  const add = (id: string, title: string, description: string, location: string, lines: string[]) => {
    body.push(
      "BEGIN:VEVENT", `UID:${id}@novera`, `DTSTAMP:${stamp}`, `SUMMARY:${escape(title)}`,
      ...(description ? [`DESCRIPTION:${escape(description)}`] : []),
      ...(location ? [`LOCATION:${escape(location)}`] : []),
      ...lines, "END:VEVENT",
    );
  };

  for (const e of src.events) {
    const recurring = Boolean(e.recurrence);
    const useZone = recurring && src.timezone === FIXED_ZONE;
    zoned ||= useZone;
    const times = useZone
      ? [`DTSTART;TZID=${FIXED_ZONE}:${local(e.starts_at)}`, `DTEND;TZID=${FIXED_ZONE}:${local(e.ends_at)}`]
      : [`DTSTART:${utc(e.starts_at)}`, `DTEND:${utc(e.ends_at)}`];
    add(e.id, e.title, e.description, e.location, [
      ...times,
      ...(recurring ? [`RRULE:${e.recurrence}`] : []),
      ...(e.remind_at ? alarm(e.title, e.remind_at, e.starts_at, recurring) : []),
    ]);
  }

  for (const t of src.tasks) {
    if (!t.due_at || t.status === "done") continue;
    const w = toWall(t.due_at, src.timezone);
    const times = w.time === NO_TIME
      ? [`DTSTART;VALUE=DATE:${day(w.date)}`, `DTEND;VALUE=DATE:${day(addDays(w.date, 1))}`]
      : [`DTSTART:${utc(t.due_at)}`, `DTEND:${utc(new Date(Date.parse(t.due_at) + 30 * 60_000).toISOString())}`];
    add(t.id, t.title, t.description, t.location, [...times, ...(t.remind_at ? alarm(t.title, t.remind_at, t.due_at, false) : [])]);
  }

  const zone = zoned
    ? ["BEGIN:VTIMEZONE", `TZID:${FIXED_ZONE}`, "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0300", "TZOFFSETTO:+0300", "TZNAME:+03", "END:STANDARD", "END:VTIMEZONE"]
    : [];
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Novera//Ajanda//TR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "X-WR-CALNAME:Novera", "REFRESH-INTERVAL;VALUE=DURATION:PT15M", "X-PUBLISHED-TTL:PT15M",
    ...zone, ...body, "END:VCALENDAR",
  ];
  return `${lines.map(fold).join("\r\n")}\r\n`;
}
