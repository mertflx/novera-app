// Akıllı kaydın ortak sözleşmesi. Uygulama, Kestirmeler ve MCP aynı tipleri kullanır.

export type CaptureTable = "tasks" | "events" | "notes";
export type CaptureSource = "app" | "voice" | "shortcut" | "mcp";

export type CaptureSettings = {
  timezone: string;
  event_minutes: number;
  /** Dakika; -1 = hatırlatma yok */
  event_remind_minutes: number;
  task_remind_minutes: number;
  ai_capture: boolean;
};

/** public.api_context() yanıtı */
export type CaptureContext = {
  settings: CaptureSettings;
  projects: { id: string; name: string; keywords: string[] }[];
  /** Ders programındaki ders adları (otomatik kategori için) */
  lessons?: string[];
  tasks: { id: string; title: string; due_at: string | null; remind_at: string | null }[];
  events: { id: string; title: string; starts_at: string; ends_at: string; remind_at: string | null }[];
};

/** Henüz olmayan, kayıtla birlikte oluşturulacak proje */
export type NewCategory = { name: string; color: string; keywords: string[] };

/** Çözümlenmiş tek kayıt. Tarih ve saat kullanıcının saat dilimindeki duvar saatidir. */
export type Draft = {
  type: "task" | "event" | "note" | "reminder";
  title: string;
  date: string | null; // YYYY-MM-DD
  time: string | null; // HH:MM
  durationMinutes: number | null;
  project_id: string | null;
  /** Yalnızca project_id boşken */
  category?: NewCategory;
  priority: 0 | 1 | 2;
  recurrence: string | null;
  location: string;
  tags: string[];
};

export type Parsed =
  | { intent: "create"; drafts: Draft[]; /** false: yerel sonuç şüpheli, yapay zekâya sorulabilir */ confident: boolean }
  | { intent: "complete"; query: string }
  | { intent: "update"; query: string; shiftMinutes: number | null; date: string | null; time: string | null };

/** POST /api/capture gövdesi */
export type CaptureRequest = {
  text: string;
  /** İstemcinin ürettiği uuid. Yeniden denemede aynı anahtar gönderilir, ikinci kayıt oluşmaz. */
  key?: string;
  /** Kaydın yazıldığı an (ISO). Çevrimdışı bekleyen "2 saat sonra" doğru hesaplansın diye. */
  at?: string;
  source?: CaptureSource;
  /** Belirsiz eşleşmede kullanıcının seçtiği kayıt */
  target?: string;
  /** Detaylar bölümünde elle seçilenler; çözümlemenin üstüne yazar */
  override?: { project_id?: string | null; priority?: 0 | 1 | 2; date?: string; time?: string; description?: string; type?: "task" | "event" | "note" };
};

export type CaptureItem = { table: CaptureTable; id: string; title: string; /** "Bugün 15.00" ya da "" */ when: string };

/** POST /api/capture yanıtı */
export type CaptureResult = {
  key?: string;
  /** saved: işlendi · ambiguous: choices içinden seçilmeli · not_found: eşleşen kayıt yok */
  status: "saved" | "ambiguous" | "not_found";
  action: "create" | "complete" | "update";
  /** Bildirimde gösterilecek hazır metin: "Komite toplantısı · Bugün 15.00" */
  message: string;
  items: CaptureItem[];
  choices?: CaptureItem[];
  duplicate?: boolean;
};
