import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAgenda, lessonsWith, nextUp } from "./agenda.ts";

const lesson = (id: string, day: number, start_time: string, end_time: string) => ({ id, schedule_id: "s", title: id, day, start_time, end_time, room: "" });

test("lessonsWith: sıradaki dersle aynı günün kalan dersleri, sırayla", () => {
  // 23 Aralık 2026 Çarşamba (3)
  const lessons = [lesson("ogle", 3, "13:00", "15:00"), lesson("sabah", 3, "09:40", "12:00"), lesson("persembe", 4, "09:00", "10:00")] as Parameters<typeof buildAgenda>[0]["lessons"];
  const items = buildAgenda({ events: [], tasks: [], lessons, exams: [], birthdays: [] }, "2026-12-22", 8, "Europe/Istanbul");
  const ids = (now: string) => lessonsWith(items, nextUp(items, new Date(now))).map((i) => i.id);

  assert.deepEqual(ids("2026-12-22T12:00:00Z"), ["sabah", "ogle"]);
  // İlk ders sürerken de ikisi birlikte; bittikten sonra yalnız kalan
  assert.deepEqual(ids("2026-12-23T07:00:00Z"), ["sabah", "ogle"]);
  assert.deepEqual(ids("2026-12-23T09:30:00Z"), ["ogle"]);
  assert.deepEqual(lessonsWith(items, null), []);
  assert.deepEqual(lessonsWith(items, { ...items[0], kind: "event" }), []);
});
