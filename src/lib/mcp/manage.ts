// MCP *_duzenle araçları: şema, doğrulama ve api_manage_write değerlerine çeviri (saf, node ile sınanır).
import { fromWall, NO_TIME } from "../capture/time.ts";
import { HOLDING_SYMBOL, isFund } from "../holding-import.ts";
import { guessSite } from "../subscriptions.ts";
import { normalizeUrl } from "../url.ts";

type Obj = Record<string, unknown>;

/** Modelin düzeltip yeniden deneyebileceği Türkçe girdi hatası. */
export class InputError extends Error {}
const bad = (message: string): never => {
  throw new InputError(message);
};

type Field =
  | { type: "text"; column: string; max: number; empty?: boolean; nullable?: boolean; hint?: string }
  | { type: "int"; column: string; min: number; max: number; nullable?: boolean; hint?: string }
  | { type: "num"; column: string; zero?: boolean; nullable?: boolean; hint?: string }
  | { type: "date" | "time" | "uuid"; column: string; nullable?: boolean; hint?: string }
  | { type: "enum"; column: string; values: Record<string, unknown>; hint?: string }
  | { type: "bool"; column: string; hint?: string };

export type Table = "birthdays" | "lessons" | "exams" | "events" | "tasks" | "notes" | "holdings" | "project_links" | "gift_ideas" | "subscriptions";
export type Op = "insert" | "update" | "delete";

type Spec = {
  table: Table;
  description: string;
  fields: Record<string, Field>;
  /** Eklemede zorunlu alanlar */
  required: string[];
  /** Alanlar arası denetim; dönen işlev saat diliminden bağımlı değerleri üretir */
  finish?: (a: Obj, values: Obj, op: Op) => ((tz: string) => Obj) | void;
};

const text = (column: string, max: number, hint?: string, empty = false): Field => ({ type: "text", column, max, hint, empty });
const date = (column: string, hint?: string, nullable = false): Field => ({ type: "date", column, hint, nullable });
const time = (column: string, hint?: string, nullable = false): Field => ({ type: "time", column, hint, nullable });
const uuid = (column: string, hint?: string, nullable = false): Field => ({ type: "uuid", column, hint, nullable });
const projectId = uuid("project_id", "Proje kimliği (novera_etkinlikler ya da novera_notlar listeler); null projeden çıkarır", true);
const remind: Field = { type: "int", column: "remind_minutes", min: -1, max: 10080, hint: "Kaç dakika önce hatırlatılsın; -1 hatırlatma yok" };

/** Şubat 29 yıl bilinmiyorsa geçerlidir. */
export const realDay = (day: number, month: number, year = 2000) => day >= 1 && day <= new Date(Date.UTC(year, month, 0)).getUTCDate();

const endAfterStart = (a: Obj) => {
  if (typeof a.baslangic === "string" && typeof a.bitis === "string" && a.bitis <= a.baslangic) bad("bitis, baslangic saatinden sonra olmalı.");
};

/** Şemasız adresi tamamlar; web adresi değilse modele bildirir. */
const cleanUrl = (values: Obj) => {
  if (typeof values.url === "string") values.url = normalizeUrl(values.url) ?? bad("link geçerli bir web adresi olmalı (ör. https://site.com/urun).");
};

const cleanCurrency = (values: Obj) => {
  if (typeof values.currency !== "string") return;
  values.currency = values.currency.toUpperCase();
  if (!/^[A-Z]{3}$/.test(values.currency as string)) bad("para_birimi üç harfli kod olmalı (ör. TRY, USD).");
};

export const SPECS: Record<string, Spec> = {
  novera_portfoy_duzenle: {
    table: "holdings",
    description:
      "Kullanıcının portföy KAYDINI düzenler (elindeki hisse ve fonların listesi). Alım satım yapmaz, emir vermez, para hareketi yoktur. Güncelle ve sil için id: novera_portfoy. Aynı sembol zaten varsa ekleme, güncelle.",
    fields: {
      sembol: text("symbol", 15, "BIST: THYAO.IS, ABD: AAPL, fon: FON.TMG"),
      ad: text("name", 80, "Görünen ad", true),
      adet: { type: "num", column: "quantity", nullable: true, hint: "Toplam adet (yeni toplam, fark değil)" },
      ort_maliyet: { type: "num", column: "avg_cost", zero: true, nullable: true, hint: "Birim ortalama maliyet; null siler" },
      fon_degeri: { type: "num", column: "snapshot_value", nullable: true, hint: "Yalnızca fon: toplam değer (TL)" },
    },
    required: ["sembol"],
    finish(a, values, op) {
      if (typeof values.symbol === "string") {
        const symbol = values.symbol.toUpperCase();
        if (!HOLDING_SYMBOL.test(symbol)) bad("sembol yalnızca A-Z, rakam ve . - = ^ içerebilir (ör. THYAO.IS).");
        if (isFund(symbol) && !/^FON\.[A-Z0-9]{3}$/.test(symbol)) bad("fon sembolü FON.XXX biçiminde olmalı.");
        values.symbol = symbol;
        if (!isFund(symbol)) {
          if (a.fon_degeri != null) bad("fon_degeri yalnızca FON. ile başlayan sembollerde kullanılır.");
          values.snapshot_value = null;
        }
        if (op === "insert" && values.quantity == null && !(isFund(symbol) && values.snapshot_value != null)) {
          bad(isFund(symbol) ? "fon için adet ya da fon_degeri gerekli." : "hisse için adet gerekli.");
        }
      }
    },
  },
  novera_dogum_gunu_duzenle: {
    table: "birthdays",
    description: "Doğum günü ekler, günceller ya da siler. Güncelle ve sil için id: novera_dogum_gunleri.",
    fields: {
      ad: text("name", 80, "Kişinin adı"),
      gun: { type: "int", column: "day", min: 1, max: 31 },
      ay: { type: "int", column: "month", min: 1, max: 12 },
      yil: { type: "int", column: "year", min: 1900, max: 2100, nullable: true, hint: "Doğum yılı; bilinmiyorsa verme" },
      not: text("note", 300, undefined, true),
    },
    required: ["ad", "gun", "ay"],
    finish(a) {
      if (typeof a.gun === "number" && typeof a.ay === "number" && !realDay(a.gun, a.ay, typeof a.yil === "number" ? a.yil : 2000)) {
        bad("gun ve ay gerçek bir tarih olmalı.");
      }
    },
  },
  novera_ders_duzenle: {
    table: "lessons",
    description:
      "Haftalık ders programındaki tek bir dersi ekler, günceller ya da siler (her hafta tekrarlar; tek seferlik buluşma için novera_etkinlik_duzenle). Güncelle ve sil için id: novera_ders_programi. program_id verilmezse ana programa eklenir.",
    fields: {
      ad: text("title", 120, "Ders adı"),
      gun: { type: "int", column: "day", min: 1, max: 7, hint: "1=Pazartesi … 7=Pazar" },
      baslangic: time("start_time"),
      bitis: time("end_time"),
      derslik: text("room", 60, undefined, true),
      program_id: uuid("schedule_id", "Ders programı kimliği"),
    },
    required: ["ad", "gun", "baslangic", "bitis"],
    finish: (a) => endAfterStart(a),
  },
  novera_sinav_duzenle: {
    table: "exams",
    description: "Sınav ekler, günceller ya da siler. Güncelle ve sil için id: novera_sinavlar.",
    fields: {
      ad: text("title", 120, "Ders ya da sınav adı"),
      tur: { type: "enum", column: "kind", values: { vize: "vize", final: "final", butunleme: "butunleme", quiz: "quiz", diger: "diger" } },
      tarih: date("exam_date"),
      baslangic: time("start_time", undefined, true),
      bitis: time("end_time", undefined, true),
      derslik: text("room", 80, undefined, true),
    },
    required: ["ad", "tarih"],
    finish: (a) => endAfterStart(a),
  },
  novera_etkinlik_duzenle: {
    table: "events",
    description:
      "Takvim etkinliği (belirli tarih ve saatte toplantı, randevu) ekler, günceller ya da siler. Güncelle ve sil için id: novera_etkinlikler. Saat kullanıcının yerel saatidir. Zamanı değiştirirken tarih ve saat birlikte verilir; süre ve hatırlatma korunur. Tekrarlayan etkinliği silmek tüm tekrarları siler.",
    fields: {
      baslik: text("title", 300),
      tarih: date("starts_at"),
      saat: time("starts_at"),
      bitis_saati: time("ends_at", "Verirsen tarih ve saat de gerekli"),
      bitis_tarihi: date("ends_at", "Etkinlik başka gün bitiyorsa"),
      sure_dakika: { type: "int", column: "duration_minutes", min: 0, max: 10080 },
      konum: text("location", 200, undefined, true),
      aciklama: text("description", 5000, undefined, true),
      proje_id: projectId,
      hatirlatma_dakika: remind,
    },
    required: ["baslik", "tarih", "saat"],
    finish(a, values) {
      if ((a.tarih === undefined) !== (a.saat === undefined)) bad("tarih ve saat birlikte verilmeli.");
      if ((a.bitis_saati !== undefined || a.bitis_tarihi !== undefined) && (a.tarih === undefined || a.bitis_saati === undefined)) {
        bad("bitiş için tarih, saat ve bitis_saati birlikte verilmeli (ya da sure_dakika kullan).");
      }
      if (a.bitis_saati !== undefined && a.sure_dakika !== undefined) bad("bitis_saati ve sure_dakika birlikte verilemez.");
      delete values.starts_at;
      delete values.ends_at;
      if (a.tarih === undefined) return;
      const start = [a.tarih, a.saat] as [string, string];
      const end = a.bitis_saati === undefined ? null : ([a.bitis_tarihi ?? a.tarih, a.bitis_saati] as [string, string]);
      if (end && `${end[0]} ${end[1]}` < `${start[0]} ${start[1]}`) bad("bitiş, başlangıçtan önce olamaz.");
      return (tz) => ({ starts_at: fromWall(...start, tz), ...(end && { ends_at: fromWall(...end, tz) }) });
    },
  },
  novera_gorev_duzenle: {
    table: "tasks",
    description:
      "Görevi ayrıntılı alanlarla ekler, günceller ya da siler. Güncelle ve sil için id: novera_gorevler. Yalnızca 'tamamlandı' demek için novera_tamamla, serbest cümleden kayıt için novera_ekle daha uygundur. Saat yerel saattir; tarih değişirken saat verilmezse görev saatsiz olur.",
    fields: {
      baslik: text("title", 300),
      aciklama: text("description", 5000, undefined, true),
      tarih: date("due_at", "Son tarih; null tarihi kaldırır", true),
      saat: time("due_at", "Verirsen tarih de gerekli"),
      oncelik: { type: "int", column: "priority", min: 0, max: 2, hint: "0 normal, 1 önemli, 2 acil" },
      durum: { type: "enum", column: "status", values: { yapilacak: "todo", suruyor: "doing", bekliyor: "waiting", bitti: "done" } },
      konum: text("location", 200, undefined, true),
      proje_id: projectId,
      hatirlatma_dakika: remind,
    },
    required: ["baslik"],
    finish(a, values) {
      if (a.saat !== undefined && typeof a.tarih !== "string") bad("saat verirken tarih de verilmeli.");
      delete values.due_at;
      if (a.tarih === undefined) return;
      if (a.tarih === null) return () => ({ due_at: null });
      return (tz) => ({ due_at: fromWall(a.tarih as string, (a.saat as string | undefined) ?? NO_TIME, tz) });
    },
  },
  novera_not_duzenle: {
    table: "notes",
    description:
      "Not ekler, günceller ya da siler. Güncelle ve sil için id: novera_notlar. DİKKAT: icerik notun tamamının yerine geçer (listeler uzun notları kısaltır); sona eklemek için eklenecek_metin kullan.",
    fields: {
      baslik: text("title", 200, undefined, true),
      icerik: text("content", 100000, "Notun yeni tam içeriği", true),
      eklenecek_metin: text("append", 10000, "Mevcut içeriğin sonuna eklenir"),
      proje_id: projectId,
      sabit: { type: "bool", column: "pinned", hint: "Başa sabitle" },
    },
    required: [],
    finish(a, _values, op) {
      if (a.icerik !== undefined && a.eklenecek_metin !== undefined) bad("icerik ve eklenecek_metin birlikte verilemez.");
      if (op === "insert" && !a.baslik && !a.icerik && !a.eklenecek_metin) bad("yeni not için baslik ya da icerik gerekli.");
    },
  },
  novera_proje_linki_duzenle: {
    table: "project_links",
    description:
      "Projelerim sayfasındaki proje linkini (ör. Vercel'deki bir uygulama ya da düzenleme sayfası) ekler, günceller ya da siler. Güncelle ve sil için id: novera_proje_linkleri. Görevlerin bağlandığı projelerle ilgisi yoktur.",
    fields: {
      ad: text("title", 120, "Kısa ve akılda kalır ad"),
      link: text("url", 2000, "Tam web adresi"),
      not: text("note", 500, "Ne işe yaradığı", true),
      sabit: { type: "bool", column: "pinned", hint: "Başa sabitle" },
    },
    required: ["ad", "link"],
    finish: (_a, values) => cleanUrl(values),
  },
  novera_hediye_duzenle: {
    table: "gift_ideas",
    description:
      "Hediye fikri ekler, günceller ya da siler. Güncelle ve sil için id: novera_hediye_fikirleri. Ürün linkini biliyorsan mutlaka ekle, uydurma; güncel fiyatı Novera linkten kendisi okumaya çalışır.",
    fields: {
      baslik: text("title", 200, "Hediye fikri ya da ürün adı"),
      link: { type: "text", column: "url", max: 2000, nullable: true, hint: "Ürün sayfasının tam adresi; null siler" },
      not: text("note", 1000, "Kime, ne için, beden, renk…", true),
      fiyat: { type: "num", column: "price", nullable: true, hint: "Biliniyorsa fiyat; null siler" },
      para_birimi: text("currency", 3, "ISO kodu, varsayılan TRY"),
    },
    required: ["baslik"],
    finish(_a, values) {
      cleanUrl(values);
      cleanCurrency(values);
    },
  },
  novera_abonelik_duzenle: {
    table: "subscriptions",
    description:
      "Abonelik KAYDI ekler, günceller ya da siler; satın alma ya da iptal yapmaz. Güncelle ve sil için id: novera_abonelikler. Tutarı ya da yenilenme tarihini bilmiyorsan uydurma, kullanıcıya sor. link alanına hizmetin resmi sitesini her zaman ver.",
    fields: {
      ad: text("name", 120, "Hizmet adı, ör. Netflix"),
      tutar: { type: "num", column: "amount", hint: "Dönem başına tutar" },
      para_birimi: text("currency", 3, "ISO kodu, varsayılan TRY"),
      donem: { type: "enum", column: "cycle", values: { haftalik: "weekly", aylik: "monthly", uc_aylik: "quarterly", alti_aylik: "semiannual", yillik: "yearly" }, hint: "Ödeme dönemi, varsayılan aylik" },
      yenilenme_tarihi: date("renews_on", "Sıradaki ya da bilinen bir ödeme günü; sonraki tarihler kendiliğinden hesaplanır"),
      link: { type: "text", column: "url", max: 2000, nullable: true, hint: "Hizmetin resmi ana sayfası, ör. https://www.netflix.com; logo buradan alınır" },
      etkin: { type: "bool", column: "active", hint: "false durdurur, toplama katılmaz" },
      not: text("note", 500, undefined, true),
    },
    required: ["ad", "tutar", "yenilenme_tarihi"],
    finish(_a, values, op) {
      cleanUrl(values);
      cleanCurrency(values);
      if (typeof values.amount === "number") {
        // Sütun numeric(12,2)
        const amount = Math.round(values.amount * 100) / 100;
        if (amount <= 0 || amount > 9999999999.99) bad("tutar 0,01 ile 9999999999,99 arasında olmalı.");
        values.amount = amount;
      }
      if (typeof values.renews_on === "string" && (values.renews_on < "2000-01-01" || values.renews_on > "2100-12-31")) {
        bad("yenilenme_tarihi 2000 ile 2100 arasında olmalı.");
      }
      if (op === "insert" && values.url === undefined) {
        const site = guessSite(values.name as string);
        if (site) values.url = site;
      }
    },
  },
};

const OPS: Record<string, Op> = { ekle: "insert", guncelle: "update", sil: "delete" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const isDate = (v: string) => /^(19|20)\d\d-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

function fieldSchema(f: Field): Obj {
  const description = f.hint;
  const nullable = "nullable" in f && f.nullable;
  const typed = (type: string, extra: Obj = {}) => ({ type: nullable ? [type, "null"] : type, ...extra, ...(description && { description }) });
  switch (f.type) {
    case "text": return typed("string", { maxLength: f.max, ...(!f.empty && { minLength: 1 }) });
    case "int": return typed("integer", { minimum: f.min, maximum: f.max });
    case "num": return typed("number", f.zero ? { minimum: 0 } : { exclusiveMinimum: 0 });
    case "bool": return typed("boolean");
    case "enum": return typed("string", { enum: Object.keys(f.values) });
    case "date": return typed("string", { pattern: "^\\d{4}-\\d{2}-\\d{2}$", description: ["YYYY-MM-DD", description].filter(Boolean).join(". ") });
    case "time": return typed("string", { pattern: "^([01]\\d|2[0-3]):[0-5]\\d$", description: ["HH:MM", description].filter(Boolean).join(". ") });
    case "uuid": return typed("string", { format: "uuid" });
  }
}

export const MANAGE_TOOLS = Object.entries(SPECS).map(([name, spec]) => ({
  name,
  description: spec.description,
  inputSchema: {
    type: "object",
    properties: {
      islem: { type: "string", enum: Object.keys(OPS), description: `ekle için zorunlu: ${spec.required.join(", ") || "baslik ya da icerik"}. guncelle yalnızca verilen alanları değiştirir.` },
      id: { type: "string", format: "uuid", description: "guncelle ve sil için kayıt kimliği" },
      ...Object.fromEntries(Object.entries(spec.fields).map(([key, f]) => [key, fieldSchema(f)])),
    },
    required: ["islem"],
    additionalProperties: false,
  },
  annotations: { readOnlyHint: false, destructiveHint: true },
}));

function fieldValue(key: string, f: Field, v: unknown): unknown {
  if (v === null) return "nullable" in f && f.nullable ? null : bad(`${key} boş (null) olamaz.`);
  const s = typeof v === "string" ? v.trim() : "";
  switch (f.type) {
    case "text":
      if (typeof v !== "string" || v.length > f.max || (!f.empty && !s)) bad(`${key} ${f.empty ? "" : "boş olmayan "}en fazla ${f.max} karakterlik metin olmalı.`);
      return s;
    case "int":
      return Number.isInteger(v) && (v as number) >= f.min && (v as number) <= f.max ? v : bad(`${key} ${f.min} ile ${f.max} arasında tam sayı olmalı.`);
    case "num":
      return typeof v === "number" && Number.isFinite(v) && (f.zero ? v >= 0 : v > 0) ? v : bad(`${key} ${f.zero ? "sıfır ya da daha büyük" : "sıfırdan büyük"} bir sayı olmalı.`);
    case "bool":
      return typeof v === "boolean" ? v : bad(`${key} true ya da false olmalı.`);
    case "enum":
      return typeof v === "string" && Object.hasOwn(f.values, v) ? f.values[v] : bad(`${key} şunlardan biri olmalı: ${Object.keys(f.values).join(", ")}.`);
    case "date":
      return isDate(s) ? s : bad(`${key} YYYY-MM-DD biçiminde gerçek bir tarih olmalı.`);
    case "time":
      return /^([01]\d|2[0-3]):[0-5]\d$/.test(s) ? s : bad(`${key} HH:MM biçiminde olmalı.`);
    case "uuid":
      return UUID.test(s) ? s : bad(`${key} listeleme aracından alınan bir kimlik (uuid) olmalı.`);
  }
}

export type Write = { table: Table; op: Op; id: string | null; values: (tz: string) => Obj };

/** Araç girdisini doğrular; hata InputError olarak fırlatılır. */
export function parseWrite(name: string, args: Obj): Write {
  const spec = SPECS[name];
  const op = typeof args.islem === "string" && Object.hasOwn(OPS, args.islem) ? OPS[args.islem] : bad("islem şunlardan biri olmalı: ekle, guncelle, sil.");
  const unknown = Object.keys(args).filter((k) => k !== "islem" && k !== "id" && !Object.hasOwn(spec.fields, k));
  if (unknown.length) bad(`Bilinmeyen alan: ${unknown.join(", ")}.`);

  let id: string | null = null;
  if (op === "insert") {
    if (args.id !== undefined) bad("ekle işleminde id verilmez.");
  } else {
    id = typeof args.id === "string" && UUID.test(args.id) ? args.id : bad(`${args.islem} için id gerekli (listeleme aracından al).`);
  }
  if (op === "delete") return { table: spec.table, op, id, values: () => ({}) };

  const given: Obj = {};
  const values: Obj = {};
  for (const [key, field] of Object.entries(spec.fields)) {
    if (args[key] === undefined) continue;
    const value = fieldValue(key, field, args[key]);
    values[field.column] = value;
    // Alanlar arası denetim girdideki adlarla yapılır
    given[key] = field.type === "enum" ? args[key] : value;
  }
  if (op === "insert") {
    const missing = spec.required.filter((k) => given[k] === undefined || given[k] === null);
    if (missing.length) bad(`ekle için gerekli: ${missing.join(", ")}.`);
  } else if (!Object.keys(given).length) {
    bad("guncelle için değiştirilecek en az bir alan ver.");
  }
  const later = spec.finish?.(given, values, op);
  return { table: spec.table, op, id, values: (tz) => ({ ...values, ...later?.(tz) }) };
}

/** Veritabanı hatasını modelin anlayacağı Türkçe iletiye çevirir. */
export function dbMessage(error: unknown): string {
  const { code, message } = (error ?? {}) as { code?: string; message?: string };
  if (code === "P0002") return "Kayıt bulunamadı; kimliği listeleme aracından yeniden al.";
  if ((code === "22023" || code === "23505") && message) return message;
  if (code === "23514") return "Değerler kurallara uymuyor (bitiş saati başlangıçtan sonra olmalı; hisse için adet gerekli).";
  if (code === "23502") return "Zorunlu bir alan boş bırakılamaz.";
  if (code?.startsWith("22")) return "Tarih, saat ya da sayı geçersiz.";
  return "İşlem yapılamadı, tekrar dene.";
}
