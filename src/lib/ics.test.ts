// node --test src/lib/ics.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromWall } from "./capture/time.ts";
import { buildIcs, type IcsSource } from "./ics.ts";

const TZ = "Europe/Istanbul";
const at = (date: string, time: string) => fromWall(date, time, TZ);
const event = (over: Partial<IcsSource["events"][number]> = {}) => ({
  id: "e1", title: "Komite; toplantısı, A\\B", description: "bir\niki", location: "", starts_at: at("2026-12-23", "15:00"), ends_at: at("2026-12-23", "16:00"),
  remind_at: at("2026-12-23", "14:30"), recurrence: null, ...over,
});
const build = (over: Partial<IcsSource> = {}) => buildIcs({ timezone: TZ, events: [], tasks: [], ...over }, new Date("2026-12-22T07:00:00Z"));

test("kaçışlar, CRLF, UTC saat ve alarm", () => {
  const ics = build({ events: [event()] });
  assert.ok(ics.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(ics.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(ics));
  assert.ok(ics.includes("SUMMARY:Komite\\; toplantısı\\, A\\\\B\r\n"));
  assert.ok(ics.includes("DESCRIPTION:bir\\niki\r\n"));
  assert.ok(ics.includes("UID:e1@novera"));
  assert.ok(ics.includes("DTSTART:20261223T120000Z"));
  assert.ok(ics.includes("TRIGGER;VALUE=DATE-TIME:20261223T113000Z"));
  assert.ok(ics.includes("X-PUBLISHED-TTL:PT15M"));
  assert.ok(!ics.includes("VTIMEZONE"));
});

test("tekrarlayan etkinlik yerel saat ve VTIMEZONE ile; başka dilimde UTC", () => {
  const events = [event({ recurrence: "FREQ=WEEKLY;BYDAY=WE" })];
  const ics = build({ events });
  assert.ok(ics.includes("BEGIN:VTIMEZONE"));
  assert.ok(ics.includes("DTSTART;TZID=Europe/Istanbul:20261223T150000"));
  assert.ok(ics.includes("RRULE:FREQ=WEEKLY;BYDAY=WE"));
  assert.ok(ics.includes("TRIGGER:-PT30M"));
  assert.ok(build({ events, timezone: "Europe/Berlin" }).includes("DTSTART:20261223T120000Z"));
});

test("saatli görev 30 dk, saatsiz görev tüm gün; bitmiş ve tarihsiz atlanır", () => {
  const task = (id: string, due_at: string | null, status: "todo" | "done" = "todo") => ({ id, title: id, description: "", location: "", due_at, remind_at: null, status });
  const ics = build({ tasks: [task("t1", at("2026-12-23", "09:00")), task("t2", at("2026-12-31", "23:59")), task("t3", null), task("t4", at("2026-12-23", "09:00"), "done")] });
  assert.ok(ics.includes("DTSTART:20261223T060000Z\r\nDTEND:20261223T063000Z"));
  assert.ok(ics.includes("DTSTART;VALUE=DATE:20261231\r\nDTEND;VALUE=DATE:20270101"));
  assert.equal(ics.match(/BEGIN:VEVENT/g)?.length, 2);
});

test("uzun satırlar 75 sekizlide, karakter bölünmeden katlanır", () => {
  const title = "ğüşİöç😀".repeat(30);
  const ics = build({ events: [event({ title })] });
  for (const line of ics.split("\r\n")) assert.ok(Buffer.byteLength(line) <= 75, line);
  assert.ok(ics.replace(/\r\n /g, "").includes(`SUMMARY:${title}`));
});
