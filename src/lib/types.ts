export type TaskStatus = "todo" | "doing" | "waiting" | "done";
export type Priority = 0 | 1 | 2; // 0 normal, 1 önemli, 2 acil

export type Project = { id: string; name: string; color: string; logo: string | null; sort_order: number; keywords: string[]; created_at: string };

export type Task = {
  id: string;
  project_id: string | null;
  title: string;
  description: string;
  status: TaskStatus;
  priority: Priority;
  due_at: string | null;
  /** Kullanıcının seçtiği hatırlatma anı. Boşsa bitişe 24 saat ve 1 saat kala otomatik bildirilir. */
  remind_at: string | null;
  completed_at: string | null;
  /** iCalendar RRULE alt kümesi, ör. "FREQ=MONTHLY;BYMONTHDAY=15". Tamamlanınca sonraki görevi veritabanı oluşturur. */
  recurrence: string | null;
  location: string;
  tags: string[];
  recurs_from: string | null;
  created_at: string;
};

/** Takvim etkinliği. Tekrarlayan etkinlik bitince veritabanı onu bir sonraki tarihe taşır. */
export type CalendarEvent = {
  id: string;
  project_id: string | null;
  title: string;
  description: string;
  location: string;
  tags: string[];
  starts_at: string;
  ends_at: string;
  remind_at: string | null;
  recurrence: string | null;
  completed_at: string | null;
  created_at: string;
};

export type Note = {
  id: string;
  project_id: string | null;
  title: string;
  content: string;
  pinned: boolean;
  tags: string[];
  created_at: string;
  updated_at: string;
};

export type Schedule = { id: string; name: string; color: string; is_primary: boolean; created_at: string };

export type Lesson = {
  id: string;
  schedule_id: string;
  day: number; // 1 = Pazartesi … 7 = Pazar
  start_time: string; // HH:MM:SS
  end_time: string;
  title: string;
  room: string;
};

export type ExamKind = "vize" | "final" | "butunleme" | "quiz" | "diger";

export type Exam = {
  id: string;
  title: string;
  kind: ExamKind;
  exam_date: string; // YYYY-MM-DD
  start_time: string | null; // HH:MM:SS
  end_time: string | null;
  room: string;
  created_at: string;
};

export const EXAM_KIND_LABEL: Record<ExamKind, string> = {
  vize: "Vize",
  final: "Final",
  butunleme: "Bütünleme",
  quiz: "Quiz",
  diger: "Diğer",
};

export type GradeCourse = { id: string; name: string; midterm: number | null; midterm_weight: number; created_at: string };

export type Birthday = { id: string; name: string; month: number; day: number; year: number | null; note: string };

export type Holding = {
  id: string;
  symbol: string;
  name: string;
  quantity: number | null;
  snapshot_value: number | null;
  avg_cost: number | null;
  created_at: string;
};

/** Projelerim sayfasındaki link (görev projeleriyle ilgisi yoktur) */
export type ProjectLink = { id: string; title: string; url: string; note: string; pinned: boolean; created_at: string };

export type GiftIdea = {
  id: string;
  title: string;
  url: string | null;
  note: string;
  /** Linkten okunan ya da elle girilen son fiyat */
  price: number | null;
  currency: string;
  price_checked_at: string | null;
  created_at: string;
};

export type SubscriptionCycle = "weekly" | "monthly" | "quarterly" | "semiannual" | "yearly";

export type Subscription = {
  id: string;
  name: string;
  /** Hizmetin sitesi; logo buradan alınır */
  url: string | null;
  /** Dönem başına ödenen tutar */
  amount: number;
  currency: string;
  cycle: SubscriptionCycle;
  /** Bilinen bir ödeme günü (YYYY-MM-DD); sıradaki tarih bundan hesaplanır (subscriptions.ts) */
  renews_on: string;
  /** false: durduruldu, toplamlara katılmaz */
  active: boolean;
  note: string;
  created_at: string;
};

export type Settings = {
  user_id: string;
  display_name: string;
  city_name: string | null;
  latitude: number | null;
  longitude: number | null;
  timezone: string;
  notify_tasks: boolean;
  notify_lessons: boolean;
  notify_birthdays: boolean;
  lesson_lead_minutes: number;
  notify_weather: boolean;
  notify_portfolio_close: boolean;
  notify_exams: boolean;
  notify_digest: boolean;
  digest_hour: number; // 0–23, sabah özeti
  /** Sessiz saatler (0–23, yerel). Başlangıç = bitiş ise kapalı. */
  quiet_start: number;
  quiet_end: number;
  weather_hour: number; // 0–23, yerel saat
  show_exams: boolean;
  /** Final/bütünleme sınavında başarı için gereken en düşük not (yarıyıl sonu sınav limiti) */
  grade_final_min: number;
  /** Hedeflenen ham başarı notu (vize × ağırlık + final × %60) */
  grade_target: number;
  /** Akıllı kayıt varsayılanları. Hatırlatma dakikalarında -1 = hatırlatma yok. */
  event_minutes: number;
  event_remind_minutes: number;
  task_remind_minutes: number;
  /** Karmaşık ifadelerde Gemini kullanılsın mı */
  ai_capture: boolean;
  /** Hediye fikirleri sayfasının 4 haneli ekran kilidi; null ise kilit yok */
  gift_pin: string | null;
  /** Son kaydedilen aracı kurum nakit bakiyesi (TL); null = bilinmiyor. */
  portfolio_cash_try: number | null;
  portfolio_cash_checked_at: string | null;
  /** Hesaba bağlı tema (tüm cihazlar); null ise henüz seçilmedi */
  theme: "light" | "dark" | "system" | null;
  /** iPhone widget'ının teması; "auto" uygulamanınkini izler */
  widget_theme: "auto" | "light" | "dark" | "black" | "blue" | "violet" | "green";
  /** Widget'a dokununca: ana ekrandaki uygulama (iki adres biçimi) ya da tarayıcı */
  widget_open: "app" | "app_alt" | "browser";
};

export type Quote = {
  symbol: string;
  name: string;
  price: number;
  previousClose: number;
  /** Bir hafta önceki (7 gün önce ya da öncesindeki son işlem günü) kapanış; alınamazsa null. */
  weekAgoClose: number | null;
  currency: string;
};

export type Tables = {
  projects: Project;
  tasks: Task;
  events: CalendarEvent;
  notes: Note;
  schedules: Schedule;
  lessons: Lesson;
  birthdays: Birthday;
  holdings: Holding;
  exams: Exam;
  grade_courses: GradeCourse;
  project_links: ProjectLink;
  gift_ideas: GiftIdea;
  subscriptions: Subscription;
};

export const STATUS_LABEL: Record<TaskStatus, string> = {
  todo: "Yapılacak",
  doing: "Sürüyor",
  waiting: "Bekliyor",
  done: "Bitti",
};

export const PROJECT_COLORS = ["#A78BFA", "#60A5FA", "#34D399", "#FBBF24", "#F472B6", "#FB923C", "#22D3EE", "#F87171"];
