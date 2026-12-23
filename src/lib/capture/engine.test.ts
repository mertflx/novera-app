// node --test src/lib/capture/engine.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { validateAi } from "./ai.ts";
import { buildFeed, planCapture } from "./engine.ts";
import { fromWall } from "./time.ts";
import type { CaptureContext, CaptureRequest, Draft, Parsed } from "./types";

const TZ = "Europe/Istanbul";
const at = (date: string, time: string) => fromWall(date, time, TZ);
const NOW = new Date(at("2026-12-22", "10:00"));

const ctx = (over: Partial<CaptureContext> = {}): CaptureContext => ({
  settings: { timezone: TZ, event_minutes: 60, event_remind_minutes: 30, task_remind_minutes: 0, ai_capture: true },
  projects: [{ id: "p1", name: "TİYATRO", keywords: ["komite"] }],
  tasks: [],
  events: [],
  ...over,
});
const draft = (over: Partial<Draft> = {}): Draft => ({ type: "task", title: "Süt al", date: null, time: null, durationMinutes: null, project_id: null, priority: 0, recurrence: null, location: "", tags: [], ...over });
const create = (...drafts: Draft[]): Parsed => ({ intent: "create", drafts, confident: true });

type Op = { op: string; table: string; id: string; values: Record<string, unknown> };
function plan(parsed: Parsed, context = ctx(), req: Partial<CaptureRequest> = {}, now = NOW) {
  let n = 0;
  const out = planCapture(parsed, context, { text: "ham metin", ...req }, now, () => `id${++n}`);
  return { ops: out.ops as Op[], result: out.result };
}

test("saatli toplantı etkinlik olur", () => {
  const { ops, result } = plan(create(draft({ type: "event", title: "Komite toplantısı", date: "2026-12-22", time: "15:00", project_id: "p1" })));
  assert.equal(ops[0].table, "events");
  assert.equal(ops[0].values.starts_at, at("2026-12-22", "15:00"));
  assert.equal(ops[0].values.ends_at, at("2026-12-22", "16:00"));
  assert.equal(ops[0].values.remind_at, at("2026-12-22", "14:30"));
  assert.equal(result.message, "Komite toplantısı · Bugün 15.00");
});

test("geçmiş hatırlatma anı şimdiye çekilir", () => {
  const { ops } = plan(create(draft({ type: "event", date: "2026-12-22", time: "10:10" })));
  assert.equal(ops[0].values.remind_at, NOW.toISOString());
});

test("görev hatırlatmaları", () => {
  const due = (d: Partial<Draft>, context = ctx()) => plan(create(draft(d)), context).ops[0].values;
  assert.deepEqual([due({}).due_at, due({}).remind_at], [null, null]);
  assert.equal(due({ date: "2026-12-23" }).due_at, at("2026-12-23", "23:59"));
  assert.equal(due({ date: "2026-12-23" }).remind_at, null);
  assert.equal(due({ date: "2026-12-23", type: "reminder" }).remind_at, at("2026-12-23", "09:00"));
  const off = ctx({ settings: { ...ctx().settings, task_remind_minutes: -1 } });
  assert.equal(due({ date: "2026-12-23", time: "12:00" }, off).remind_at, null);
  assert.equal(due({ date: "2026-12-23", time: "12:00", type: "reminder" }, off).remind_at, at("2026-12-23", "12:00"));
  // Tarihsiz saat: geçtiyse yarın
  assert.equal(due({ time: "09:00" }).due_at, at("2026-12-23", "09:00"));
});

test("otomatik kategori yalnızca proje yokken işleme yazılır", () => {
  const category = { name: "Ders", color: "#60A5FA", keywords: ["ders"] };
  const types = ["task", "note"] as const;
  for (const type of types) {
    assert.deepEqual(plan(create(draft({ type, category }))).ops[0].values.category, category);
    assert.ok(!("category" in plan(create(draft({ type, category, project_id: "p1" }))).ops[0].values));
  }
});

test("tarihsiz etkinlik göreve düşer; not ve çoklu kayıt mesajları", () => {
  assert.equal(plan(create(draft({ type: "event" }))).ops[0].table, "tasks");
  const long = "fikir ".repeat(20).trim();
  const note = plan(create(draft({ type: "note", title: long })));
  assert.deepEqual([note.ops[0].values.title, note.ops[0].values.content], ["", long]);
  assert.ok(note.result.message.startsWith("Not · fikir"));
  assert.ok(note.result.message.length <= 66);
  assert.equal(plan(create(draft(), draft({ title: "Kargoyu teslim et" }))).result.message, "2 kayıt · Süt al, Kargoyu teslim et");
});

test("elle seçilenler üstüne yazar", () => {
  const { ops } = plan(create(draft()), ctx(), { override: { project_id: "p1", priority: 2, date: "2026-12-24", description: "not" } });
  assert.deepEqual([ops[0].values.project_id, ops[0].values.priority, ops[0].values.description, ops[0].values.due_at], ["p1", 2, "not", at("2026-12-24", "23:59")]);
  const forced = plan({ intent: "complete", query: "x" }, ctx(), { override: { type: "note" } });
  assert.deepEqual([forced.ops[0].table, forced.ops[0].values.title, forced.result.action], ["notes", "ham metin", "create"]);
});

const task = (id: string, title: string, due_at: string | null = null) => ({ id, title, due_at, remind_at: null });
const event = (id: string, title: string, starts_at: string) => ({ id, title, starts_at, ends_at: new Date(Date.parse(starts_at) + 3_600_000).toISOString(), remind_at: new Date(Date.parse(starts_at) - 1_800_000).toISOString() });

test("tamamlama: eşleşme, belirsizlik, seçim", () => {
  const same = ctx({ tasks: [task("a", "Süt al", at("2026-12-25", "23:59")), task("b", "Süt al", at("2026-12-23", "23:59"))] });
  const done = plan({ intent: "complete", query: "süt al" }, same);
  assert.equal(done.ops[0].id, "b");
  assert.equal(done.result.message, "Tamamlandı · Süt al");

  const two = ctx({ tasks: [task("a", "Komite raporu"), task("b", "Komite sunumu")] });
  const amb = plan({ intent: "complete", query: "komite" }, two);
  assert.equal(amb.result.status, "ambiguous");
  assert.equal(amb.ops.length, 0);
  assert.equal(amb.result.choices!.length, 2);
  assert.equal(plan({ intent: "complete", query: "komite" }, two, { target: "b" }).ops[0].id, "b");
  assert.equal(plan({ intent: "complete", query: "fatura" }, two).result.status, "not_found");
});

test("taşıma: kaydırma, saat değişimi, en yakın etkinlik", () => {
  const context = ctx({ events: [event("late", "Komite toplantısı", at("2026-12-29", "15:00")), event("soon", "Komite toplantısı", at("2026-12-23", "15:00"))] });
  const moved = plan({ intent: "update", query: "komite toplantısı", shiftMinutes: 60, date: null, time: null }, context);
  assert.equal(moved.ops[0].id, "soon");
  assert.deepEqual(moved.ops[0].values, { starts_at: at("2026-12-23", "16:00"), ends_at: at("2026-12-23", "17:00"), remind_at: at("2026-12-23", "15:30") });
  assert.equal(moved.result.message, "Komite toplantısı · Yarın 16.00");

  const tasks = ctx({ tasks: [task("t", "Rapor yaz", at("2026-12-23", "23:59"))] });
  const timed = plan({ intent: "update", query: "rapor yaz", shiftMinutes: null, date: null, time: "14:00" }, tasks);
  assert.deepEqual(timed.ops[0].values, { due_at: at("2026-12-23", "14:00"), remind_at: at("2026-12-23", "14:00") });
});

test("yapay zekâ yanıtı sıkı denetlenir", () => {
  const item = { type: "task", title: "Toplantı", date: "2026-12-23", time: "15:00", durationMinutes: null, project: "tiyatro", priority: 0, recurrence: null, location: "", tags: [] };
  const projects = ctx().projects;
  const ok = validateAi({ intent: "create", items: [item] }, "toplantı", projects);
  assert.equal(ok?.intent === "create" && ok.drafts[0].project_id, "p1");
  for (const bad of [{ date: "2026-02-30" }, { time: "25:00" }, { recurrence: "FREQ=HOURLY" }, { priority: 3 }, { type: "x" }, { title: "" }]) {
    assert.equal(validateAi({ intent: "create", items: [{ ...item, ...bad }] }, "toplantı", projects), null, JSON.stringify(bad));
  }
  assert.equal(validateAi({ intent: "create", items: Array(11).fill(item) }, "x", projects), null);
});

test("ajanda akışı: gecikenler ve sınav ayarı", () => {
  const row = (id: string, due_at: string | null) => ({ id, title: id, due_at, status: "todo" as const, location: "", project_id: null, priority: 0 });
  const feed = buildFeed({
    timezone: TZ, show_exams: false, projects: [], events: [], lessons: [], birthdays: [],
    exams: [{ id: "x", title: "Vize", kind: "vize", exam_date: "2026-12-23", start_time: null, end_time: null, room: "", created_at: "" }],
    tasks: [row("geç", at("2026-12-21", "23:59")), row("bugün", at("2026-12-22", "23:59")), row("boş", null)],
  }, NOW);
  assert.deepEqual([feed.tasks.overdue[0].id, feed.tasks.today[0].id, feed.tasks.undated[0].id, feed.upcoming.length], ["geç", "bugün", "boş", 0]);
  assert.equal(feed.tasks.today[0].when, "Bugün");
});
