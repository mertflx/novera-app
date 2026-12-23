"use client";

// Akıllı kaydın gönderim kuyruğu: yazılan cümle önce telefonda saklanır, sonra sunucuya gider.
// İnternet yokken kayıt kaybolmaz; aynı anahtar yeniden gönderildiği için ikinci kayıt oluşmaz.
import { useSyncExternalStore } from "react";
import { refreshTable } from "@/lib/data";
import { toast } from "@/lib/toast";
import type { CaptureRequest, CaptureResult, CaptureSource, CaptureTable } from "./types";

export type OutboxEntry = {
  key: string;
  text: string;
  at: string;
  source: CaptureSource;
  override?: CaptureRequest["override"];
  target?: string;
  state: "pending" | "failed";
  error?: string;
  /** Gönderim gecikti ya da başarısız oldu: listede gösterilir (hemen gidenler yanıp sönmesin) */
  held?: boolean;
};

type Options = { source?: CaptureSource; override?: CaptureRequest["override"]; target?: string; at?: string };

const STORAGE_KEY = "novera-outbox";
const BACKOFF = [5_000, 15_000, 60_000];
const EMPTY: OutboxEntry[] = [];

/* ---------- Depo ---------- */

let memory: OutboxEntry[] = EMPTY;
let memoryOnly = false; // localStorage yazılamıyorsa (gizli mod, kota) bellekten devam
let snapshot: OutboxEntry[] | null = null;
const listeners = new Set<() => void>();

function read(): OutboxEntry[] {
  if (memoryOnly) return memory;
  try {
    const list: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "[]");
    return Array.isArray(list) ? (list as OutboxEntry[]).filter((e) => typeof e?.key === "string" && typeof e.text === "string") : EMPTY;
  } catch {
    return memory;
  }
}

function publish(list: OutboxEntry[]) {
  snapshot = list;
  for (const l of listeners) l();
}

function write(list: OutboxEntry[]) {
  memory = list;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    memoryOnly = true;
  }
  publish(list);
}

const patch = (key: string, values: Partial<OutboxEntry>) => write(read().map((e) => (e.key === key ? { ...e, ...values } : e)));
const remove = (key: string) => write(read().filter((e) => e.key !== key));
const holdPending = () => write(read().map((e) => (e.state === "pending" ? { ...e, held: true } : e)));

function subscribe(cb: () => void) {
  listeners.add(cb);
  snapshot = read(); // dinleyici yokken başka sekme yazmış olabilir
  const onStorage = (e: StorageEvent) => e.key === STORAGE_KEY && publish(read());
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(cb);
    window.removeEventListener("storage", onStorage);
  };
}

export function useOutbox(): OutboxEntry[] {
  return useSyncExternalStore(subscribe, () => (snapshot ??= read()), () => EMPTY);
}

/* ---------- Yönlendirme (bildirim düğmeleri için; AppShell bağlar) ---------- */

let navigate: (href: string) => void = (href) => window.location.assign(href);
export function setNavigator(fn: (href: string) => void) {
  navigate = fn;
}

/* ---------- Gönderim ---------- */

export function capture(text: string, opts: Options = {}): string {
  const key = crypto.randomUUID();
  write([...read(), { key, text, at: opts.at ?? new Date().toISOString(), source: opts.source ?? "app", override: opts.override, target: opts.target, state: "pending" }]);
  void flush();
  return key;
}

let running: Promise<void> | null = null;
let again = false;
let timer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;
let offlineNotified = false;
let wired = false;

function wire() {
  if (wired) return;
  wired = true;
  window.addEventListener("online", () => void flush());
  document.addEventListener("visibilitychange", () => document.visibilityState === "visible" && void flush());
}

/** Bekleyenleri sırayla gönderir. Aynı anda tek tur döner (sekmeler arasında da). */
export function flush(): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  wire();
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      if (navigator.locks) await navigator.locks.request(STORAGE_KEY, drain);
      else await drain();
    } while (again);
  })().finally(() => {
    running = null;
  });
  return running;
}

function scheduleRetry() {
  if (timer) return;
  timer = setTimeout(() => {
    timer = null;
    void flush();
  }, BACKOFF[Math.min(failures++, BACKOFF.length - 1)]);
}

function notifyOffline() {
  if (offlineNotified) return;
  offlineNotified = true;
  toast("Kaydedildi · internet gelince eşitlenecek");
}

async function drain() {
  const tried = new Set<string>();
  for (;;) {
    const entry = read().find((e) => e.state === "pending" && !tried.has(e.key));
    if (!entry) return;
    tried.add(entry.key);

    const slow = setTimeout(() => patch(entry.key, { held: true }), 1500);
    let res: Response | null = null;
    let data: (Partial<CaptureResult> & { error?: unknown }) | null = null;
    try {
      const body: CaptureRequest = { text: entry.text, key: entry.key, at: entry.at, source: entry.source, target: entry.target, override: entry.override };
      if (navigator.onLine !== false) {
        res = await fetch("/api/capture", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(30_000) });
        data = await res.json().catch(() => null);
      }
    } catch {
      res = null;
    }
    clearTimeout(slow);

    if (!res) {
      holdPending();
      notifyOffline();
      scheduleRetry();
      return;
    }
    // Oturum düşmüş: tekrar tekrar deneme; bir sonraki açılışta ya da kayıtta yeniden gönderilir
    if (res.status === 401 || res.redirected) {
      holdPending();
      return;
    }
    if (res.status === 429) {
      holdPending();
      scheduleRetry();
      return;
    }
    if (res.ok && data?.status) {
      remove(entry.key);
      failures = 0;
      offlineNotified = false;
      handle(entry, data as CaptureResult);
    } else if (res.ok || res.status >= 500 || res.status === 408) {
      // Bu kayıt sonra yeniden denenir; arkasındakiler beklemesin
      patch(entry.key, { held: true });
      scheduleRetry();
    } else {
      const error = typeof data?.error === "string" && data.error ? data.error : "Kaydedilemedi.";
      patch(entry.key, { state: "failed", error });
      toast(error, "error");
    }
  }
}

/* ---------- Sonuç ---------- */

/** Geri alma ve seçim için oturum boyunca hatırlananlar */
const savedTables = new Map<string, CaptureTable[]>();
const awaiting = new Map<string, OutboxEntry>();

const EDIT_HREF: Record<CaptureTable, (id: string) => string> = {
  tasks: (id) => `/gorevler?gorev=${id}`,
  events: (id) => `/ajanda?etkinlik=${id}`,
  notes: (id) => `/gorevler?sekme=notlar&not=${id}`,
};

function handle(entry: OutboxEntry, result: CaptureResult) {
  if (result.status === "saved") {
    const tables = [...new Set(result.items.map((i) => i.table))];
    savedTables.set(entry.key, tables);
    refreshTable("projects"); // sunucu otomatik kategori oluşturmuş olabilir
    tables.forEach((t) => refreshTable(t));
    const item = result.items[0];
    toast(result.message, "success", {
      actions: [
        ...(result.action === "create" && item ? [{ label: "Düzenle", onClick: () => navigate(EDIT_HREF[item.table](item.id)) }] : []),
        {
          label: "Geri Al",
          onClick: () => void undoCapture(entry.key).then((ok) => toast(ok ? "Geri alındı" : "Geri alınamadı.", ok ? "info" : "error")),
        },
      ],
    });
    return;
  }
  awaiting.set(entry.key, entry);
  if (result.status === "ambiguous") {
    toast(result.message, "info", {
      duration: 15_000,
      actions: (result.choices ?? []).slice(0, 4).map((c) => ({ label: c.when ? `${c.title} · ${c.when}` : c.title, onClick: () => resolveChoice(entry.key, c.id) })),
    });
  } else {
    toast(result.message, "info", {
      actions: [{ label: "Görev olarak ekle", onClick: () => void capture(entry.text, { source: entry.source, at: entry.at, override: { ...entry.override, type: "task" } }) }],
    });
  }
}

/** Belirsiz eşleşmede seçilen kayıtla aynı cümleyi yeni anahtarla yeniden gönderir. */
export function resolveChoice(key: string, target: string) {
  const e = awaiting.get(key);
  if (!e) return;
  awaiting.delete(key);
  capture(e.text, { source: e.source, at: e.at, override: e.override, target });
}

export function retry(key: string) {
  patch(key, { state: "pending", error: undefined });
  void flush();
}

export function discard(key: string) {
  remove(key);
}

export async function undoCapture(key: string): Promise<boolean> {
  try {
    const res = await fetch("/api/capture/undo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key }) });
    const data: { ok?: boolean } | null = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) return false;
    refreshTable("projects"); // geri alma otomatik kategoriyi de silebilir
    (savedTables.get(key) ?? (["tasks", "events", "notes"] as const)).forEach((t) => refreshTable(t));
    return true;
  } catch {
    return false;
  }
}
