"use client";

import { useEffect, useSyncExternalStore } from "react";
import { supabase } from "./supabase/client";
import type { Settings, Tables } from "./types";
import { toast } from "./toast";

/**
 * Tablo başına tek bir paylaşımlı bellek deposu.
 * - İlk kullanımda satırları çeker, Supabase Realtime ile diğer cihazlardaki değişiklikleri canlı uygular.
 * - Yazmalar iyimserdir: arayüz anında güncellenir, hata olursa geri alınır.
 * Erişim denetimi burada değil veritabanında (RLS) yapılır.
 */
type TableName = keyof Tables;
type Row = { id: string };
type Store = { rows: Row[]; loaded: boolean; listeners: Set<() => void>; started: boolean; snapshot: Snapshot<Row> };
type Snapshot<T> = { rows: T[]; loaded: boolean };

const stores = new Map<string, Store>();
const EMPTY: Snapshot<Row> = { rows: [], loaded: false };

function getStore(table: string): Store {
  let s = stores.get(table);
  if (!s) {
    s = { rows: [], loaded: false, listeners: new Set(), started: false, snapshot: EMPTY };
    stores.set(table, s);
  }
  return s;
}

function commit(s: Store, rows: Row[], loaded = s.loaded) {
  s.rows = rows;
  s.loaded = loaded;
  s.snapshot = { rows, loaded };
  for (const l of s.listeners) l();
}

async function fetchAll(table: string) {
  const s = getStore(table);
  const { data, error } = await supabase().from(table).select("*");
  if (error) {
    toast("Veriler yüklenemedi. Bağlantını kontrol et.", "error");
    return;
  }
  commit(s, data as Row[], true);
}

function start(table: string) {
  const s = getStore(table);
  if (s.started) return;
  s.started = true;
  void fetchAll(table);
  const channel = supabase()
    .channel(`live:${table}`)
    .on("postgres_changes", { event: "*", schema: "public", table }, (payload) => {
      // Satır içeriği gelmediyse (ör. soket henüz kullanıcı kimliğiyle yetkilenmemişse) tahmin etme, yeniden çek.
      if (payload.errors?.length || !((payload.eventType === "DELETE" ? payload.old : payload.new) as Row)?.id) {
        void fetchAll(table);
        return;
      }
      if (payload.eventType === "DELETE") {
        const id = (payload.old as Row).id;
        commit(s, s.rows.filter((r) => r.id !== id));
      } else {
        const row = payload.new as Row;
        const exists = s.rows.some((r) => r.id === row.id);
        commit(s, exists ? s.rows.map((r) => (r.id === row.id ? row : r)) : [...s.rows, row]);
      }
    });
  // Soketi kullanıcının oturum anahtarıyla yetkilendir; aksi halde RLS canlı olayları gizler.
  void supabase()
    .realtime.setAuth()
    .catch(() => {})
    .then(() =>
      channel.subscribe((status) => {
        // Bağlantı koptuktan sonra yeniden kurulursa kaçan değişiklikleri al.
        if (status === "SUBSCRIBED" && s.loaded) void fetchAll(table);
      }),
    );
}

/** Tabloyu yeniden çeker (ör. sunucu tarafında yazıldıktan sonra); henüz kullanılmayan depoya dokunmaz. */
export function refreshTable(table: TableName): void {
  if (stores.get(table)?.started) void fetchAll(table);
}

export function useTable<K extends TableName>(table: K): Snapshot<Tables[K]> {
  const s = getStore(table);
  useEffect(() => start(table), [table]);
  return useSyncExternalStore(
    (cb) => {
      s.listeners.add(cb);
      return () => s.listeners.delete(cb);
    },
    () => s.snapshot,
    () => EMPTY,
  ) as Snapshot<Tables[K]>;
}

export async function insertRow<K extends TableName>(table: K, values: Partial<Tables[K]>): Promise<Tables[K] | null> {
  const s = getStore(table);
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  // Dizi/metin sütunları veritabanı yanıtı gelmeden de tanımlı olsun (bu varsayılanlar gönderilmez)
  const optimistic = { created_at: now, updated_at: now, tags: [], keywords: [], location: "", recurrence: null, ...values, id } as unknown as Row;
  commit(s, [...s.rows, optimistic]);
  const { data, error } = await supabase().from(table).insert({ ...values, id } as Record<string, unknown>).select().single();
  if (error) {
    commit(s, s.rows.filter((r) => r.id !== id));
    toast("Kaydedilemedi.", "error");
    return null;
  }
  commit(s, s.rows.map((r) => (r.id === id ? (data as Row) : r)));
  return data as Tables[K];
}

export async function updateRow<K extends TableName>(table: K, id: string, patch: Partial<Tables[K]>): Promise<boolean> {
  const s = getStore(table);
  const before = s.rows.find((r) => r.id === id);
  commit(s, s.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  const { error } = await supabase().from(table).update(patch as Record<string, unknown>).eq("id", id);
  if (error) {
    if (before) commit(s, s.rows.map((r) => (r.id === id ? before : r)));
    toast("Değişiklik kaydedilemedi.", "error");
    return false;
  }
  return true;
}

export async function deleteRow<K extends TableName>(table: K, id: string): Promise<boolean> {
  const s = getStore(table);
  const before = s.rows;
  commit(s, s.rows.filter((r) => r.id !== id));
  const { error } = await supabase().from(table).delete().eq("id", id);
  if (error) {
    commit(s, before);
    toast("Silinemedi.", "error");
    return false;
  }
  return true;
}

/* ---------- Ayarlar (kullanıcı başına tek satır) ---------- */

let settings: Settings | null = null;
let settingsLoaded = false;
let settingsStarted = false;
const settingsListeners = new Set<() => void>();
let settingsSnap: { settings: Settings | null; loaded: boolean } = { settings: null, loaded: false };
const SETTINGS_EMPTY = settingsSnap;

function commitSettings(next: Settings | null) {
  settings = next;
  settingsLoaded = true;
  settingsSnap = { settings, loaded: true };
  for (const l of settingsListeners) l();
}

async function startSettings() {
  if (settingsStarted) return;
  settingsStarted = true;
  // init_account: ayar satırını oluşturur; tekrar çağrılması zararsızdır.
  const { data, error } = await supabase().rpc("init_account");
  if (error) {
    settingsStarted = false;
    toast("Hesap bilgileri yüklenemedi.", "error");
    return;
  }
  commitSettings(data as Settings);
}

export function useSettings() {
  useEffect(() => void startSettings(), []);
  return useSyncExternalStore(
    (cb) => {
      settingsListeners.add(cb);
      return () => settingsListeners.delete(cb);
    },
    () => settingsSnap,
    () => SETTINGS_EMPTY,
  );
}

export async function updateSettings(patch: Partial<Settings>) {
  if (!settings || !settingsLoaded) return;
  const before = settings;
  commitSettings({ ...settings, ...patch });
  const { error } = await supabase().from("settings").update(patch).eq("user_id", before.user_id);
  if (error) {
    commitSettings(before);
    toast("Ayar kaydedilemedi.", "error");
  }
}

/** Çıkışta bellekteki tüm veriyi temizle. */
export function resetData() {
  stores.clear();
  settings = null;
  settingsLoaded = false;
  settingsStarted = false;
  settingsSnap = SETTINGS_EMPTY;
}
