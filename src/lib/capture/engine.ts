// Kayıt motoru: çözümlenmiş metni veritabanı işlemlerine çevirir (planCapture, saf) ve tek hattan uygular (runCapture).
// Ajanda akışı (widget, televizyon, MCP) da burada kurulur.
import type { SupabaseClient } from "@supabase/supabase-js";
import { buildAgenda, nextUp, type AgendaItem, type AgendaSource } from "../agenda.ts";
import { aiParse } from "./ai.ts";
import { categorize } from "./categorize.ts";
import { matchTitle, parseCapture } from "./parse.ts";
import { fromWall, NO_TIME, addDays, toWall, whenLabel } from "./time.ts";
import type { CaptureContext, CaptureItem, CaptureRequest, CaptureResult, Draft, Parsed } from "./types";

type Plan = { ops: unknown[]; result: CaptureResult };
type Task = CaptureContext["tasks"][number];
type Event = CaptureContext["events"][number];

const MINUTE = 60_000;
const minus = (iso: string, minutes: number) => new Date(Date.parse(iso) - minutes * MINUTE).toISOString();
const shorten = (s: string, max: number) => (s.length > max ? `${s.slice(0, max - 1).trimEnd()}…` : s);
const lower = (s: string) => s.trim().toLocaleLowerCase("tr");

// --- Yeni kayıt ---

function planDraft(d: Draft, ctx: CaptureContext, now: Date, id: string, description: string): { op: unknown; item: CaptureItem } {
  const s = ctx.settings;
  const tz = s.timezone;
  const title = d.title.trim();
  const tags = d.tags.slice(0, 20);
  const location = d.location.slice(0, 200);
  const place = { project_id: d.project_id, ...(!d.project_id && d.category && { category: d.category }) };
  const insert = (table: CaptureItem["table"], values: Record<string, unknown>, shown: string, at: string | null) => ({
    op: { op: "insert", table, id, values },
    item: { table, id, title: shown, when: whenLabel(at, now, tz) },
  });

  if (d.type === "note") {
    const long = title.length > 80;
    const content = [long ? title : "", description].filter(Boolean).join("\n\n");
    return insert("notes", { ...place, title: long ? "" : title, content, tags }, shorten(title, 80), null);
  }

  let { date } = d;
  if (!date && d.time) {
    const wall = toWall(now, tz);
    date = d.time > wall.time ? wall.date : addDays(wall.date, 1);
  }
  const name = title.slice(0, 300);
  const common = { ...place, title: name, description: description.slice(0, 5000), location, tags, recurrence: d.recurrence };

  if (d.type === "event" && date && d.time) {
    const start = fromWall(date, d.time, tz);
    let remind = s.event_remind_minutes < 0 ? null : minus(start, s.event_remind_minutes);
    // Hatırlatma anı geçmiş ama etkinlik henüz başlamamışsa hemen haber verilir
    if (remind && remind < now.toISOString() && start > now.toISOString()) remind = now.toISOString();
    const end = minus(start, -(d.durationMinutes ?? s.event_minutes));
    return insert("events", { ...common, starts_at: start, ends_at: end, remind_at: remind }, name, start);
  }

  const due = date ? fromWall(date, d.time ?? NO_TIME, tz) : null;
  let remind: string | null = null;
  if (due && d.time) {
    const lead = d.type === "reminder" ? Math.max(s.task_remind_minutes, 0) : s.task_remind_minutes;
    remind = lead < 0 ? null : minus(due, lead);
  } else if (date && d.type === "reminder") {
    remind = fromWall(date, "09:00", tz);
  }
  return insert("tasks", { ...common, priority: d.priority, due_at: due, remind_at: remind }, name, due);
}

/** Detaylar bölümünde elle seçilenler çözümlemenin üstüne yazar. */
function applyOverride(parsed: Parsed, req: CaptureRequest): Parsed {
  const o = req.override;
  if (!o) return parsed;
  if (parsed.intent !== "create") {
    if (!o.type) return parsed;
    parsed = {
      intent: "create",
      confident: true,
      drafts: [{ type: o.type, title: req.text.trim(), date: null, time: null, durationMinutes: null, project_id: null, priority: 0, recurrence: null, location: "", tags: [] }],
    };
  }
  const single = parsed.drafts.length === 1;
  return {
    ...parsed,
    drafts: parsed.drafts.map((d) => ({
      ...d,
      ...(o.project_id !== undefined && { project_id: o.project_id }),
      ...(o.priority !== undefined && { priority: o.priority }),
      ...(single && o.date && { date: o.date }),
      ...(single && o.time && { time: o.time }),
      ...(single && o.type && { type: o.type }),
    })),
  };
}

// --- Tamamlama ve taşıma ---

const scored = <T extends { title: string }>(list: T[], query: string) =>
  list.map((row) => ({ row, score: matchTitle(query, row.title) })).filter((x) => x.score >= 0.5).sort((a, b) => b.score - a.score);

const taskItem = (t: Task, now: Date, tz: string): CaptureItem => ({ table: "tasks", id: t.id, title: t.title, when: whenLabel(t.due_at, now, tz) });
const eventItem = (e: Event, now: Date, tz: string): CaptureItem => ({ table: "events", id: e.id, title: e.title, when: whenLabel(e.starts_at, now, tz) });

const miss = (action: CaptureResult["action"], message: string): Plan => ({ ops: [], result: { status: "not_found", action, message, items: [] } });
const ambiguous = (action: CaptureResult["action"], choices: CaptureItem[]): Plan => ({
  ops: [],
  result: { status: "ambiguous", action, message: "Birden fazla eşleşme var, birini seç", items: [], choices: choices.slice(0, 4) },
});

function planComplete(query: string, ctx: CaptureContext, req: CaptureRequest, now: Date): Plan {
  const tz = ctx.settings.timezone;
  let task: Task | undefined;
  if (req.target) {
    task = ctx.tasks.find((t) => t.id === req.target);
  } else {
    const hits = scored(ctx.tasks, query);
    const close = hits.filter((h) => hits[0].score - h.score <= 0.1 + 1e-9).map((h) => h.row);
    if (new Set(close.map((t) => lower(t.title))).size > 1) return ambiguous("complete", close.map((t) => taskItem(t, now, tz)));
    // Aynı adlılardan en erken tarihli olan; tarihsizler sona
    task = close.sort((a, b) => (a.due_at ? Date.parse(a.due_at) : Infinity) - (b.due_at ? Date.parse(b.due_at) : Infinity) || 0)[0];
  }
  if (!task) return miss("complete", "Eşleşen açık görev bulunamadı");
  return {
    ops: [{ op: "update", table: "tasks", id: task.id, values: { status: "done" } }],
    result: { status: "saved", action: "complete", message: `Tamamlandı · ${task.title}`, items: [taskItem(task, now, tz)] },
  };
}

function planUpdate(p: Extract<Parsed, { intent: "update" }>, ctx: CaptureContext, req: CaptureRequest, now: Date): Plan {
  const tz = ctx.settings.timezone;
  const dated = ctx.tasks.filter((t): t is Task & { due_at: string } => t.due_at !== null);
  let event = req.target ? ctx.events.find((e) => e.id === req.target) : undefined;
  let task = req.target ? dated.find((t) => t.id === req.target) : undefined;

  if (!req.target) {
    /** En yüksek puanlılar aynı adlıysa sıradaki en yakın olan, değilse null (belirsiz) */
    const pick = <T extends { title: string }>(list: T[], at: (x: T) => number): { row?: T; choices?: T[] } => {
      const hits = scored(list, p.query);
      const best = hits.filter((h) => h.score === hits[0].score).map((h) => h.row);
      if (new Set(best.map((x) => lower(x.title))).size > 1) return { choices: best };
      best.sort((a, b) => at(a) - at(b));
      return { row: best.find((x) => at(x) >= now.getTime()) ?? best.at(-1) };
    };
    const ev = pick(ctx.events, (e) => Date.parse(e.starts_at));
    if (ev.choices) return ambiguous("update", ev.choices.map((e) => eventItem(e, now, tz)));
    event = ev.row;
    if (!event) {
      const tk = pick(dated, (t) => Date.parse(t.due_at));
      if (tk.choices) return ambiguous("update", tk.choices.map((t) => taskItem(t, now, tz)));
      task = tk.row;
    }
  }

  const row = event ?? task;
  if (!row) return miss("update", "Eşleşen açık kayıt bulunamadı");
  if (p.shiftMinutes === null && !p.date && !p.time) return miss("update", "Yeni zaman anlaşılamadı");

  const from = event ? event.starts_at : task!.due_at!;
  const wall = toWall(from, tz);
  const next = p.shiftMinutes !== null ? minus(from, -p.shiftMinutes) : fromWall(p.date ?? wall.date, p.time ?? wall.time, tz);
  const delta = Date.parse(next) - Date.parse(from);
  let remind = row.remind_at ? new Date(Date.parse(row.remind_at) + delta).toISOString() : null;

  let values: Record<string, unknown>;
  if (event) {
    if (remind && remind < now.toISOString() && next > now.toISOString()) remind = now.toISOString();
    values = { starts_at: next, ends_at: new Date(Date.parse(event.ends_at) + delta).toISOString(), remind_at: remind };
  } else {
    // Saatsiz göreve saat eklenirse eski hatırlatma (09.00 gibi) kaydırılmaz, yeni saate göre kurulur
    if (wall.time === NO_TIME && toWall(next, tz).time !== NO_TIME) {
      const lead = ctx.settings.task_remind_minutes;
      remind = lead >= 0 || row.remind_at ? minus(next, Math.max(lead, 0)) : null;
    }
    values = { due_at: next, remind_at: remind };
  }
  const table = event ? "events" : "tasks";
  const when = whenLabel(next, now, tz);
  return {
    ops: [{ op: "update", table, id: row.id, values }],
    result: { status: "saved", action: "update", message: `${row.title} · ${when}`, items: [{ table, id: row.id, title: row.title, when }] },
  };
}

export function planCapture(parsed: Parsed, ctx: CaptureContext, req: CaptureRequest, now: Date, newId: () => string): Plan {
  const p = applyOverride(parsed, req);
  if (p.intent === "complete") return planComplete(p.query, ctx, req, now);
  if (p.intent === "update") return planUpdate(p, ctx, req, now);

  const description = p.drafts.length === 1 ? (req.override?.description?.trim() ?? "") : "";
  const planned = p.drafts.filter((d) => d.title.trim()).slice(0, 20).map((d) => planDraft(d, ctx, now, newId(), description));
  if (!planned.length) return miss("create", "Kaydedilecek bir şey bulunamadı");
  const items = planned.map((x) => x.item);
  const [first] = items;
  const message =
    items.length > 1 ? `${items.length} kayıt · ${items.map((i) => i.title).join(", ")}`
      : first.table === "notes" ? `Not · ${shorten(first.title, 60)}`
        : [first.title, first.when].filter(Boolean).join(" · ");
  return { ops: planned.map((x) => x.op), result: { status: "saved", action: "create", message, items } };
}

// --- Uygulama ---

/** RPC hatasında Postgres kodunu taşıyan hata nesnesini fırlatır. */
export async function rpc<T>(db: SupabaseClient, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db.rpc(fn, args);
  if (error) throw error;
  return data as T;
}

/** Çevrimdışı bekleyen kayıt yazıldığı ana göre çözülür; saçma değerler yok sayılır. */
function capturedAt(at: string | undefined, now: Date): Date {
  const t = at ? Date.parse(at) : NaN;
  return t >= now.getTime() - 30 * 86_400_000 && t <= now.getTime() + 5 * MINUTE ? new Date(t) : now;
}

const store = (db: SupabaseClient, token: string | null, key: string | null, text: string, source: string, plan: Plan) =>
  rpc<CaptureResult>(db, "api_capture", { p_token: token, p_key: key, p_text: text, p_source: source, p_ops: plan.ops, p_result: plan.result });

export async function runCapture(db: SupabaseClient, token: string | null, req: CaptureRequest): Promise<CaptureResult> {
  if (req.key) {
    const done = await rpc<CaptureResult | null>(db, "api_captured", { p_token: token, p_key: req.key });
    if (done) return done;
  }
  const ctx = await rpc<CaptureContext>(db, "api_context", { p_token: token });
  const now = capturedAt(req.at, new Date());
  let parsed: Parsed = parseCapture(req.text, ctx, now);
  let useAi = ctx.settings.ai_capture;
  if (parsed.intent === "create" && !parsed.confident && ctx.settings.ai_capture && !req.override?.type) {
    const smart = await aiParse(req.text, ctx, now);
    // Yapay zekâ az önce yanıt vermediyse kategori için bir daha beklenmez
    if (smart) parsed = smart;
    else useAi = false;
  }
  parsed = applyOverride(parsed, req);
  // Elle proje (ya da Gelen Kutusu) seçildiyse dokunulmaz
  if (parsed.intent === "create" && req.override?.project_id === undefined) {
    parsed = { ...parsed, drafts: await categorize(parsed.drafts, ctx, useAi) };
  }
  const plan = planCapture(parsed, ctx, req, now, () => crypto.randomUUID());
  if (!plan.ops.length) return plan.result;
  return store(db, token, req.key ?? null, req.text, req.source ?? "app", plan);
}

/** Kimliği bilinen görevi tamamlar (MCP). */
export async function completeTask(db: SupabaseClient, token: string | null, id: string): Promise<CaptureResult> {
  const ctx = await rpc<CaptureContext>(db, "api_context", { p_token: token });
  const text = `Tamamla: ${id}`;
  const plan = planCapture({ intent: "complete", query: "" }, ctx, { text, target: id }, new Date(), () => crypto.randomUUID());
  return plan.ops.length ? store(db, token, null, text, "mcp", plan) : plan.result;
}

// --- Ajanda akışı ---

type ProjectRow = { id: string; name: string; color: string };
/** public.api_feed() yanıtı */
export type FeedData = Omit<AgendaSource, "tasks"> & {
  timezone: string | null;
  show_exams: boolean | null;
  projects: ProjectRow[];
  tasks: (AgendaSource["tasks"][number] & { priority: number })[];
};

export type FeedItem = {
  kind: AgendaItem["kind"];
  title: string;
  when: string;
  start: string;
  end: string | null;
  allDay: boolean;
  location: string;
  project: { id: string; name: string; color: string } | null;
};
export type FeedTask = { id: string; title: string; when: string; due: string | null; priority: number; location: string; project: FeedItem["project"] };

export function buildFeed(data: FeedData, now: Date, days = 14) {
  const tz = data.timezone || "Europe/Istanbul";
  const today = toWall(now, tz).date;
  const project = (id: string | null) => {
    const p = data.projects.find((x) => x.id === id);
    return p ? { id: p.id, name: p.name, color: p.color } : null;
  };
  const agenda = buildAgenda({ ...data, exams: data.show_exams ? data.exams : [] }, today, days, tz).filter((i) => !i.done);
  const item = (i: AgendaItem): FeedItem => ({
    kind: i.kind,
    title: i.title,
    // Saatsiz kayıtta yalnızca gün yazılır
    when: whenLabel(i.allDay ? fromWall(i.date, NO_TIME, tz) : i.start, now, tz),
    start: i.start,
    end: i.end,
    allDay: i.allDay,
    location: i.location,
    project: project(i.projectId),
  });
  const task = (t: FeedData["tasks"][number]): FeedTask => ({
    id: t.id, title: t.title, when: whenLabel(t.due_at, now, tz), due: t.due_at, priority: t.priority, location: t.location, project: project(t.project_id),
  });
  const late = (t: FeedData["tasks"][number]) => t.due_at !== null && Date.parse(t.due_at) < now.getTime();
  const next = nextUp(agenda, now);
  return {
    updatedAt: now.toISOString(),
    timezone: tz,
    next: next ? item(next) : null,
    agenda: agenda.map(item),
    today: agenda.filter((i) => i.date === today && i.kind !== "task").map(item),
    upcoming: agenda.filter((i) => i.date > today && i.kind !== "task").map(item),
    tasks: {
      today: data.tasks.filter((t) => t.due_at && !late(t) && toWall(t.due_at, tz).date === today).map(task),
      overdue: data.tasks.filter(late).map(task),
      later: data.tasks.filter((t) => t.due_at && toWall(t.due_at, tz).date > today).map(task),
      undated: data.tasks.filter((t) => !t.due_at).map(task),
    },
  };
}
