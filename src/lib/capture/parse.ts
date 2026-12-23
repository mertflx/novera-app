// Yerel Türkçe çözümleyici: tek cümleden kayıt türü, tarih, saat, proje, öncelik vb. çıkarır.
// Ağ ve yapay zekâ kullanmaz. Emin olamadığında confident=false döner; çağıran isterse Gemini'ye sorar.
import { addDays, dayDiff, fromWall, toWall, weekday } from "./time.ts";
import type { CaptureContext, Draft, Parsed } from "./types";

/* ---------- Metin yardımcıları ---------- */

const FOLD: Record<string, string> = { ı: "i", ğ: "g", ü: "u", ş: "s", ö: "o", ç: "c", â: "a", î: "i", û: "u", "’": "'", "‘": "'", "`": "'" };
/** Küçük harfe indirip Türkçe harfleri sadeleştirir. Uzunluk korunur: bulunan konum özgün metinde de geçerlidir. */
export const fold = (s: string) =>
  Array.from(s, (c) => {
    const l = c.toLocaleLowerCase("tr");
    const one = l.length === c.length ? l : c;
    return FOLD[one] ?? one;
  }).join("");

export const words = (folded: string): string[] => folded.match(/[a-z0-9]+/g) ?? [];

/** Özgün metni ve sadeleştirilmiş kopyasını birlikte kırpar. */
class Buf {
  s: string;
  f: string;
  constructor(text: string) {
    this.s = text.normalize("NFC").replace(/\s+/g, " ").trim();
    this.f = fold(this.s);
  }
  cut(re: RegExp, keep = ""): RegExpMatchArray | null {
    const m = this.f.match(re);
    if (!m) return null;
    const i = m.index!;
    this.s = `${this.s.slice(0, i)} ${keep} ${this.s.slice(i + m[0].length)}`.replace(/\s+/g, " ").trim();
    this.f = fold(this.s);
    return m;
  }
}

/** Yazım hatası toleransı: tek harf fazla/eksik/farklı ya da yer değiştirmiş. */
function near(a: string, b: string): boolean {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  const ra = a.slice(i);
  const rb = b.slice(i);
  return ra.slice(1) === rb.slice(1) || ra === rb.slice(1) || ra.slice(1) === rb || (ra[0] === rb[1] && ra[1] === rb[0] && ra.slice(2) === rb.slice(2));
}

const SHORT_SUFFIX = /^('?(y|n|s)?[iuae]|'?[dt][ae]n?|'?n?[iu]n|l[ae]r\w*)?$/;
/** Kök, ekli kelimeyle eşleşir mi: afiş→afişi, kapak→kapağında, süt→sütü */
function stemOf(root: string, token: string): boolean {
  if (token === root) return true;
  const soft: Record<string, string> = { k: "g", p: "b", t: "d" };
  const last = soft[root[root.length - 1]];
  const variants = last ? [root, root.slice(0, -1) + last] : [root];
  return variants.some((v) => token.startsWith(v) && (root.length >= 4 || SHORT_SUFFIX.test(token.slice(v.length))));
}

/** İki çekimli kelime aynı kökten mi: toplantıyı ~ toplantısı */
function sameWord(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 3) return false;
  let p = 0;
  while (p < min && a[p] === b[p]) p++;
  if (p >= Math.min(4, min) && p >= 0.6 * Math.max(a.length, b.length)) return true;
  if (stemOf(a, b) || stemOf(b, a)) return true;
  return min >= 5 && near(a, b);
}

/* ---------- Sözlükler ---------- */

const NUMS: Record<string, number> = { bir: 1, iki: 2, uc: 3, dort: 4, bes: 5, alti: 6, yedi: 7, sekiz: 8, dokuz: 9, "on bir": 11, "on iki": 12, on: 10 };
const N = "(\\d{1,3}|on bir|on iki|bir|iki|uc|dort|bes|alti|yedi|sekiz|dokuz|on)";
const num = (s: string) => NUMS[s] ?? Number(s);

const DAYS = ["pazartesi", "sali", "carsamba", "persembe", "cuma", "cumartesi", "pazar"];
const DAY_RE = "(pazartesi|pazrtesi|pazartsi|pazatesi|pzt|cumartesi|cumrtesi|cmartesi|sali|carsamba|carsanba|carsmba|persembe|persenbe|persmbe|cuma|pazar)";
const DAY_FIX: Record<string, string> = { pazrtesi: "pazartesi", pazartsi: "pazartesi", pazatesi: "pazartesi", pzt: "pazartesi", cumrtesi: "cumartesi", cmartesi: "cumartesi", carsanba: "carsamba", carsmba: "carsamba", persenbe: "persembe", persmbe: "persembe" };
const dayNo = (d: string) => DAYS.indexOf(DAY_FIX[d] ?? d) + 1;
const BYDAY = ["MO", "TU", "WE", "TH", "FR", "SA", "SU"];
const MONTHS = ["ocak", "subat", "mart", "nisan", "mayis", "haziran", "temmuz", "agustos", "eylul", "ekim", "kasim", "aralik"];

const VERBS = new Set(
  ("al yap et git ara gonder yaz bitir ode calis oku temizle hazirla cikar bak sor iste gel ver at koy kur indir yukle duzenle tasarla paylas izle ic ye kos yika topla duzelt guncelle ekle sil tamamla " +
    "basvur kaydol planla cevapla yanitla konus bul getir gotur birak dinle tekrarla coz ogren incele olustur ayarla onayla imzala yaptir aldir ugra katil hallet degistir yatir cek tasi ertele bas bastir kes utule supur yikat goster anlat hesapla karsilastir yenile sat ilet cagir kapat ac").split(" "),
);
const isVerb = (w: string) => VERBS.has(w) || /(meli|mali)(yim|yiz)?$/.test(w) || w === "lazim" || w === "gerek" || w === "gerekiyor";

const EVENTS = ["toplanti", "randevu", "gorusme", "bulusma", "etkinlik", "seminer", "konferans", "webinar", "konser", "parti", "dugun", "nikah", "mulakat", "sunum", "sinav", "vize", "soylesi", "panel", "calistay", "workshop", "kahvalti", "festival", "antrenman", "prova", "toren", "tiyatro", "ucus", "gezi", "mac", "gecesi", "yemegi", "ders", "kurs", "doktor", "disci", "berber", "kuafor", "final", "egitim", "oturum"];

/** Etkinlik adı geçiyor mu; yalnızca yazım hatasıyla eşleştiyse fuzzy=true */
function eventNoun(folded: string): { found: boolean; fuzzy: boolean } {
  let fuzzy = false;
  for (const w of words(folded)) {
    if (EVENTS.some((e) => (e.length >= 4 ? w.startsWith(e) : w === e || (w.startsWith(e) && SHORT_SUFFIX.test(w.slice(e.length)))))) return { found: true, fuzzy: false };
    if (w.length >= 6 && EVENTS.some((e) => e.length >= 7 && [e.length - 1, e.length, e.length + 1].some((n) => near(w.slice(0, n), e)))) fuzzy = true;
  }
  return { found: fuzzy, fuzzy };
}

const DONE_VERB = /\s(hallettim|hallettik|halloldu|bitirdim|bitirdik|bitti|tamamladim|tamamladik|tamamlandi|yaptim|yaptik|aldim|gonderdim|odedim|ettim|yazdim|aradim|cozdum|temizledim|yikadim|hazirladim|cikardim|okudum|teslim ettim)[.!]?$/;

/* ---------- Proje ve başlık eşleştirme ---------- */

/** Anahtar kelimenin tüm parçaları metinde art arda geçiyor mu */
export function hasPhrase(tokens: string[], phrase: string): boolean {
  const parts = words(fold(phrase));
  if (!parts.length) return false;
  return tokens.some((_, i) => parts.every((p, j) => tokens[i + j] !== undefined && stemOf(p, tokens[i + j])));
}

export function matchProject(text: string, projects: CaptureContext["projects"]): string | null {
  const tokens = words(fold(text));
  let best: string | null = null;
  let top = 0;
  for (const p of projects) {
    let score = hasPhrase(tokens, p.name) ? 100 : 0;
    for (const k of p.keywords ?? []) if (hasPhrase(tokens, k)) score += k.length;
    if (score > top) [best, top] = [p.id, score];
  }
  return best;
}

const STOP = new Set(["bu", "su", "o", "ben", "bugunku", "yarinki", "isini", "isi", "gorevini", "gorevi", "zaten", "artik", "da", "de", "ile", "ve"]);

/** Serbest ifadenin bir başlığa benzerliği (0–1). 0,5 ve üstü eşleşme sayılır. */
export function matchTitle(query: string, title: string): number {
  const q = words(fold(query)).filter((w) => !STOP.has(w));
  const t = words(fold(title));
  if (!q.length || !t.length) return 0;
  const hit = q.filter((a) => t.some((b) => sameWord(a, b))).length;
  return (0.8 * hit) / q.length + (0.2 * Math.min(hit, t.length)) / t.length;
}

/* ---------- Tarih ve saat ---------- */

type When = { date: string | null; time: string | null; duration: number | null; recurrence: string | null; relative: boolean; doubtful: boolean };
type Now = { date: string; time: string; at: Date; tz: string };

const lastDay = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const ymd = (y: number, m: number, d: number) => `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
const hm = (h: number, m: number) => `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;

/** Bugün ya da sonrasındaki ilk "ayın N'i" */
function nextMonthDay(today: string, day: number): string {
  let [y, m] = today.split("-").map(Number);
  for (let i = 0; i < 13; i++) {
    const d = ymd(y, m, Math.min(day, lastDay(y, m)));
    if (d >= today) return d;
    if (++m > 12) [y, m] = [y + 1, 1];
  }
  return today;
}
const nextWeekday = (today: string, day: number) => addDays(today, (day - weekday(today) + 7) % 7);

const PART = "(sabah|ogleden sonra|oglen|ogle|ikindi|aksam|gece)";
const PART_SUFFIX = "(?:leyin|ustu|ki)?";
const HOUR_SUFFIX = "(?:\\s?'?\\s?(?:te|ta|de|da|e|a|ye|ya|i|u|yi|yu|den|dan|ten|tan)\\b)?";
const ABOUT = "(?:\\s*(?:gibi|civari|civarinda|sularinda|sulari|olmadan))?";

function hour24(h: number, minute: number, part: string | null, exact: boolean): { h: number; nextDay: boolean; guessed: boolean } {
  if (part === "sabah") return { h: h % 24, nextDay: false, guessed: false };
  if (part === "ogle" || part === "oglen") return { h: h < 6 ? h + 12 : h, nextDay: false, guessed: false };
  if (part === "ogleden sonra" || part === "ikindi") return { h: h < 12 ? h + 12 : h, nextDay: false, guessed: false };
  if (part === "aksam") return h === 12 ? { h: 0, nextDay: true, guessed: false } : { h: h < 12 ? h + 12 : h, nextDay: false, guessed: false };
  if (part === "gece") return h === 12 ? { h: 0, nextDay: true, guessed: false } : { h: h >= 7 && h < 12 ? h + 12 : h, nextDay: false, guessed: false };
  if (exact || h >= 13 || h === 0) return { h, nextDay: false, guessed: false };
  // Gün bölümü söylenmediyse 1–7 öğleden sonradır ("3 toplantısı" = 15.00)
  return h <= 7 ? { h: h + 12, nextDay: false, guessed: false } : { h, nextDay: false, guessed: true };
}

function extractWhen(b: Buf, now: Now, isEvent: boolean): When {
  const w: When = { date: null, time: null, duration: null, recurrence: null, relative: false, doubtful: false };
  const today = now.date;
  let m: RegExpMatchArray | null;

  /* Tekrarlama */
  if ((m = b.cut(new RegExp(`\\bher ayin ${N}\\s?'?\\s?(?:i|si|u|inde|sinde|unda|unde|inci|nci)?(?:\\s?(?:de|da|gunu|gununde))?\\b`)))) {
    const d = Math.min(Math.max(num(m[1]), 1), 31);
    w.recurrence = `FREQ=MONTHLY;BYMONTHDAY=${d}`;
    w.date = nextMonthDay(today, d);
  } else if ((m = b.cut(new RegExp(`\\bher ${N} (gun|hafta|ay|yil)(?:de|da)?(?: bir)?\\b`))) && num(m[1]) > 0) {
    w.recurrence = `FREQ=${{ gun: "DAILY", hafta: "WEEKLY", ay: "MONTHLY", yil: "YEARLY" }[m[2] as "gun"]};INTERVAL=${num(m[1])}`;
  } else if ((m = b.cut(new RegExp(`\\bher ${DAY_RE}((?:\\s*(?:,|ve)\\s*${DAY_RE})*)(?: gunu)?\\b`)))) {
    const list = [m[1], ...(m[2].match(new RegExp(DAY_RE, "g")) ?? [])].map(dayNo).sort();
    w.recurrence = `FREQ=WEEKLY;BYDAY=${[...new Set(list)].map((d) => BYDAY[d - 1]).join(",")}`;
    w.date = list.map((d) => nextWeekday(today, d)).sort()[0];
  } else if (b.cut(/\b(her hafta ici|hafta ici her gun|hafta icleri)\b/)) {
    w.recurrence = "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR";
    w.date = weekday(today) > 5 ? nextWeekday(today, 1) : today;
  } else if (b.cut(/\bher gun\b/) || b.cut(/\bher(?= (sabah|aksam|gece|ogle|oglen)\b)/)) w.recurrence = "FREQ=DAILY";
  else if (b.cut(/\b(her hafta|haftada bir)\b/)) w.recurrence = "FREQ=WEEKLY";
  else if (b.cut(/\b(her ay|ayda bir)\b/)) w.recurrence = "FREQ=MONTHLY";
  else if (b.cut(/\b(her yil|her sene|yilda bir)\b/)) w.recurrence = "FREQ=YEARLY";

  /* "2 saat sonra", "yarım saat içinde", "3 gün sonra" */
  if ((m = b.cut(new RegExp(`\\b(?:(yarim)|(\\d+[.,]5)|${N}( bucuk)?)\\s*(dakika|dk|saat|sa|gun|hafta|ay)\\s*(?:sonra(?:ya|sina)?|icinde)\\b`)))) {
    const n = m[1] ? 0.5 : m[2] ? Number(m[2].replace(",", ".")) : num(m[3]) + (m[4] ? 0.5 : 0);
    const unit = m[5];
    if (unit === "gun") w.date = addDays(today, Math.round(n));
    else if (unit === "hafta") w.date = addDays(today, Math.round(n * 7));
    else if (unit === "ay") {
      const [y, mo, d] = today.split("-").map(Number);
      const total = mo - 1 + Math.round(n);
      const [ny, nm] = [y + Math.floor(total / 12), (total % 12) + 1];
      w.date = ymd(ny, nm, Math.min(d, lastDay(ny, nm)));
    } else {
      const at = toWall(new Date(now.at.getTime() + n * (unit.startsWith("s") ? 60 : 1) * 60_000), now.tz);
      w.date = at.date;
      w.time = at.time;
      w.relative = true;
      return w;
    }
  }

  /* Süre: "2 saatlik", "90 dakikalık" */
  if ((m = b.cut(new RegExp(`\\b(?:(yarim)|${N}( bucuk)?)\\s*(dakika|dk|saat)\\s?(?:lik|lugune|ligine|surecek|surer)\\b`))))
    w.duration = Math.round((m[1] ? 0.5 : num(m[2]) + (m[3] ? 0.5 : 0)) * (m[4] === "saat" ? 60 : 1));

  /* Tarih */
  if (!w.date) {
    if ((m = b.cut(new RegExp(`\\b(?:bu )?ayin ${N}\\s?'?\\s?(?:i|si|u|inde|sinde|unda|unde|ine|sine|una)?\\b`)))) w.date = nextMonthDay(today, Math.min(num(m[1]), 31));
    else if ((m = b.cut(new RegExp(`\\b(\\d{1,2}) (${MONTHS.join("|")})(?:\\s(20\\d\\d))?(?:\\s?'?(?:da|de|ta|te|a|e|ya|ye|na|ne))?\\b(?:\\s${DAY_RE})?(?: gunu)?`)))) {
      const mo = MONTHS.indexOf(m[2]) + 1;
      let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
      const d = Number(m[1]);
      if (!m[3] && ymd(y, mo, d) < today) y++;
      if (d >= 1 && d <= lastDay(y, mo)) w.date = ymd(y, mo, d);
      else w.doubtful = true;
    } else if ((m = b.f.match(/(?<!saat )\b(\d{1,2})[./](\d{1,2})(?:[./](20\d\d))?\b/)) && Number(m[2]) >= 1 && Number(m[2]) <= 12 && Number(m[1]) >= 1 && Number(m[1]) <= 31 && (m[3] || m[0].includes("/") || m[2] !== "10" || Number(m[1]) > 23)) {
      // "15.01" tarih, "15.00" ve "15.30" saattir; "15.10" saat kabul edilir
      b.cut(/(?<!saat )\b(\d{1,2})[./](\d{1,2})(?:[./](20\d\d))?\b/);
      let y = m[3] ? Number(m[3]) : Number(today.slice(0, 4));
      const [d, mo] = [Number(m[1]), Number(m[2])];
      if (!m[3] && ymd(y, mo, d) < today) y++;
      w.date = ymd(y, mo, Math.min(d, lastDay(y, mo)));
      w.doubtful = !m[3] && m[0].includes(".") && d <= 23;
    } else if (b.cut(/\b(yarindan sonra(ki gun)?|obur gun|oburku gun|ertesi gun)\b/)) w.date = addDays(today, 2);
    else if (b.cut(/\b(yarin(a|ki)?|yarn|yrin|yrn|yarinn)\b/)) w.date = addDays(today, 1);
    else if (b.cut(/\b(bugun(e|ku)?|bu gun|bugn|bgun)\b/) || b.cut(/\bbu(?= (sabah|ogle|oglen|ogleden sonra|ikindi|aksam|gece)\b)/)) w.date = today;
    else if ((m = b.cut(new RegExp(`\\b(?:haftaya|gelecek hafta|onumuzdeki hafta|diger hafta) ${DAY_RE}(?: gunu)?(?:'?(?:ye|ya|e|a))?\\b`)))) w.date = addDays(today, 7 - weekday(today) + dayNo(m[1]));
    else if (b.cut(/\bhafta sonu(na|nda)?\b/)) w.date = weekday(today) >= 6 ? today : nextWeekday(today, 6);
    else if (b.cut(/\bay sonu(na|nda)?\b/)) w.date = nextMonthDay(today, 31);
    else if ((m = b.cut(new RegExp(`\\b(?:(?:bu|gelecek|onumuzdeki) )?${DAY_RE}(?:'?(?:ye|ya))?(?: (?:gunu|gunune))?\\b(?! namaz| yeri)`)))) w.date = nextWeekday(today, dayNo(m[1]));
    else if (b.cut(/\baksama kadar\b/)) w.date = today;
    else if (b.cut(/\bhaftaya\b/)) w.date = addDays(today, 7);
    else if (b.cut(/\b(gelecek|onumuzdeki) hafta\b/)) w.date = addDays(today, 8 - weekday(today));
  }
  const hadDate = w.date !== null;

  /* Saat */
  let part: string | null = null;
  let h = -1;
  let min = 0;
  let exact = false;
  const range = b.cut(new RegExp(`\\b(?:saat )?(\\d{1,2})(?:[:.](\\d{2}))?\\s?(?:-|–|ile)\\s?(\\d{1,2})(?:[:.](\\d{2}))?(?:\\s?arasi(?:nda)?)?\\b`));
  if (range && Number(range[1]) < 24 && Number(range[3]) <= 24) {
    [h, min] = [Number(range[1]), Number(range[2] ?? 0)];
    let len = Number(range[3]) * 60 + Number(range[4] ?? 0) - h * 60 - min;
    if (len <= 0) len += 720;
    if (len > 0) w.duration = len;
  } else if ((m = b.cut(new RegExp(`\\b${PART}${PART_SUFFIX}\\s+(?:saat\\s+)?${N}(?:\\s?[:.]\\s?(\\d{2})|( bucuk))?${HOUR_SUFFIX}${ABOUT}(?=\\s|$|[,.!])`))) && num(m[2]) < 24) {
    [part, h, min] = [m[1], num(m[2]), m[4] ? 30 : Number(m[3] ?? 0)];
  } else if ((m = b.cut(new RegExp(`\\bsaat(?:ler)?\\s+(?:${PART}\\s+)?${N}(?:\\s?[:.]\\s?(\\d{2})|( bucuk))?${HOUR_SUFFIX}(?:ta)?${ABOUT}(?=\\s|$|[,.!])`))) && num(m[2]) < 24) {
    [part, h, min] = [m[1] ?? null, num(m[2]), m[4] ? 30 : Number(m[3] ?? 0)];
  } else if ((m = b.cut(new RegExp(`\\b([01]?\\d|2[0-3])[:.]([0-5]\\d)${HOUR_SUFFIX}${ABOUT}(?=\\s|$|[,!])`)))) {
    [h, min, exact] = [Number(m[1]), Number(m[2]), m[1].length === 2];
  } else if ((m = b.cut(new RegExp(`\\b${N} bucuk(?:ta)?${ABOUT}(?=\\s|$|[,.!])`))) && num(m[1]) < 24) {
    [h, min] = [num(m[1]), 30];
  } else if ((m = b.cut(/\b(\d{1,2})(?:\s?'\s?(?:te|ta|de|da|e|a|ye|ya)|(?:te|ta|de|da))(?:\s(?:kadar|dogru))?(?=\s|$|[,.!])/)) && Number(m[1]) < 24) {
    h = Number(m[1]);
  } else if ((m = b.cut(/\b(ikide|ucte|dortte|beste|altida|yedide|sekizde|dokuzda)\b/))) {
    h = NUMS[m[1].slice(0, -2)];
  } else if ((m = b.cut(/\b(\d{1,2})\s(?:gibi|civari|civarinda|sularinda)\b/)) && Number(m[1]) < 24) {
    h = Number(m[1]);
  } else if (isEvent) {
    // Yalın sayı yalnızca etkinliklerde saattir: "3 komite toplantısı", "komite toplantısı yarın 3"
    const unit = "(?!\\s*(?:kisi|tane|adet|kilo|kg|lt|litre|sayfa|soru|bolum|tl|lira|gun|saat|dakika|dk|hafta|ay|numara|\\.|%))";
    m = b.cut(new RegExp(`^(\\d{1,2})\\b${unit}`)) ?? (hadDate ? b.cut(/\b(\d{1,2})$/) : null);
    if (m && Number(m[1]) >= 1 && Number(m[1]) < 24) h = Number(m[1]);
    else if (m) w.doubtful = true;
  }

  if (h >= 0) {
    // "akşam 8" yerine "8'de akşam" gibi ters söyleyiş
    if (!part && (m = b.cut(new RegExp(`\\b${PART}${PART_SUFFIX}\\b`)))) part = m[1];
    const r = hour24(h, min, part, exact);
    let time = hm(r.h, min);
    if (!w.date) w.date = today;
    if (r.guessed && r.h < 12 && w.date === today && time <= now.time && hm(r.h + 12, min) > now.time) time = hm(r.h + 12, min);
    if (r.nextDay) w.date = addDays(w.date, 1);
    // Saati geçmişse sonraki uygun gün; gün adı söylendiyse sonraki hafta
    if (w.date === today && time <= now.time && !r.nextDay) {
      if (!hadDate) w.date = addDays(today, 1);
      else if (w.recurrence?.startsWith("FREQ=WEEKLY;BYDAY=") && !w.recurrence.includes(",")) w.date = addDays(today, 7);
    }
    w.time = time;
  }
  // Tekrarlayan kaydın bir başlangıç günü olmalı
  if (w.recurrence && !w.date) w.date = today;
  if (hadDate || w.time) b.cut(/\bkadar\b/);
  return w;
}

/* ---------- Kayıt ---------- */

const PLACES = /\b((?:konferans|toplanti|spor|sinema|seminer|dugun|cok amacli|etkinlik) (?:salonu|odasi)|(?:[a-z]+ )?(?:kampusu|kafesi|cafe|kafe|amfisi|binasi|ofisi)|amfi \d+|kutuphane|online|zoom)((?:nda|nde|sinde|de|da|den|dan)?)$/;

function cleanTitle(s: string): string {
  let t = s;
  for (let prev = ""; prev !== t; ) {
    prev = t;
    t = t.replace(/^[\s,.;:–-]+|[\s,;:–.-]+$/g, "").replace(/^(için|icin|saat|günü|gunu|da|de|ve|bir de|lütfen|lutfen|bana)\s+/i, "").replace(/\s+(için|icin|saat|günü|gunu|ve|lütfen|lutfen)$/i, "");
  }
  return t ? t[0].toLocaleUpperCase("tr") + t.slice(1) : "";
}

type Shared = { priority: 0 | 1 | 2; date: string | null };

function parseItem(text: string, ctx: Pick<CaptureContext, "projects" | "settings">, now: Now, shared: Shared): { draft: Draft; confident: boolean } {
  const b = new Buf(text);
  const whole = b.s;
  const tags: string[] = [];
  for (let m; (m = b.s.match(/(?:^|\s)#([\p{L}\d_-]{1,40})/u)); ) {
    tags.push(m[1]);
    b.s = b.s.replace(m[0], " ").replace(/\s+/g, " ").trim();
    b.f = fold(b.s);
  }

  const remind = Boolean(b.cut(/\b(bana |beni )?(hatirlat(ir misin|sana|)|unutma(yayim)?|hatirlatici( kur| ekle)?)\b/));
  const tokens = words(b.f);
  const lastWord = tokens[tokens.length - 1] ?? "";
  // "çıkarmayı hatırlat" → fiil "çıkar"
  const nominal = remind ? lastWord.match(/^(.+?)m[ae]yi$/) : null;
  const endsWithVerb = isVerb(lastWord) || Boolean(nominal);
  const noun = eventNoun(b.f);
  const isEvent = noun.found && !endsWithVerb && !remind;

  const when = extractWhen(b, now, isEvent);
  if (!when.date && shared.date) when.date = shared.date;

  let location = "";
  if (isEvent) {
    const m = b.f.match(PLACES);
    // Yer çıkınca geriye başlık kalmalı
    if (m && m.index! > 0) {
      const end = m.index! + m[1].length;
      location = b.s.slice(m.index!, end);
      location = location[0].toLocaleUpperCase("tr") + location.slice(1);
      b.s = b.s.slice(0, m.index!).trim();
      b.f = fold(b.s);
    }
  }

  let title = cleanTitle(b.s);
  if (isEvent) title = title.replace(/\s+var$/i, "");
  if (nominal) title = title.replace(/m[ae]y[ıi]$/i, "");
  const type: Draft["type"] = remind || when.relative ? "reminder" : isEvent && when.date && when.time ? "event" : "task";

  const rest = words(fold(title));
  const leftoverTime = /\b(once|haftaya|onumuzdeki|gelecek|sonraki|itibaren|arasi|bucuk|ceyrek)\b/.test(fold(title)) || new RegExp(`\\b(${MONTHS.join("|")}) (ayi|basi|sonu|ortasi)`).test(fold(title));
  // Başlıkta kalan gün/vakit ya da bağlaç, cümlenin tam çözülemediğini gösterir
  const unresolved = /\b(sabah|ogle|oglen|ogleden|aksam|pazartesi|sali|carsamba|persembe|cuma|cumartesi|pazar|yarin|bugun|hafta)[a-z]{0,4}\b|\b(sonra|icin|dogru|lazim|gerek|gerekiyor|gereken)\b/.test(fold(title));
  const looseNumber = Boolean(when.date) && !when.time && (/^\d{1,2}$/.test(rest[0] ?? "") || /^\d{1,2}$/.test(rest[rest.length - 1] ?? ""));
  const confident = Boolean(title) && !when.doubtful && !noun.fuzzy && !leftoverTime && !looseNumber && !unresolved && rest.length <= 7 && rest.filter((x) => VERBS.has(x)).length <= 1;
  if (!title) title = cleanTitle(whole);

  return {
    draft: {
      type, title: title.slice(0, 300), date: when.date, time: when.time, durationMinutes: when.duration,
      project_id: matchProject(whole, ctx.projects), priority: shared.priority, recurrence: when.recurrence, location, tags,
    },
    confident,
  };
}

/** Tek cümledeki ayrı işleri ayırır. "ve" ile virgül yalnızca iki yan da fiille bitiyorsa böler. */
function split(text: string): string[] {
  const out: string[] = [];
  const strong = /\s+(?:bir de|bide|birde|ayrica|(?<!(?:saat|dakika|dk|gun|hafta|ay) )sonra da)\s+|\s*;\s*|(?<=[a-z]{2})[.!]\s+(?=[a-z])/;
  const weak = /\s*,\s*(?:ve\s+)?|\s+ve\s+/g;
  let rest = text;
  for (let m; (m = fold(rest).match(strong)); ) {
    out.push(rest.slice(0, m.index!));
    rest = rest.slice(m.index! + m[0].length);
  }
  out.push(rest);
  return out
    .flatMap((part) => {
      const f = fold(part);
      const pieces: string[] = [];
      let from = 0;
      for (const m of f.matchAll(weak)) {
        const left = words(f.slice(from, m.index)).pop() ?? "";
        const right = words(f.slice(m.index + m[0].length).split(/,|\sve\s/)[0]).pop() ?? "";
        if (VERBS.has(left) && isVerb(right)) {
          pieces.push(part.slice(from, m.index));
          from = m.index + m[0].length;
        }
      }
      return [...pieces, part.slice(from)];
    })
    .map((s) => s.trim())
    .filter(Boolean);
}

const NOTE_PREFIX = /^(?:(?:(?:bir )?not (?:al|et|ekle|dus|olarak)|notlara ekle|fikrim var|aklima geldi)\b\s*[:,-]?|(?:not|fikir)\s*:)\s*/;
// "kullanabiliriz", "yapılabilir": öneri/fikir cümlesi
const IDEA = /(?:abilir|ebilir)(?:iz|im)?[.!]?$/;

export function parseCapture(text: string, ctx: Pick<CaptureContext, "projects" | "settings">, now: Date): Parsed {
  const tz = ctx.settings.timezone;
  const wall = toWall(now, tz);
  const n: Now = { ...wall, at: now, tz };
  const lines = text.normalize("NFC").replace(/[^\S\n]+/g, " ").trim();
  const flat = lines.replace(/\s*\n+\s*/g, "; ");
  const b = new Buf(flat);

  /* Not */
  const prefix = b.f.match(NOTE_PREFIX);
  if (prefix || (IDEA.test(b.f) && !/\b(hatirlat|unutma)\b/.test(b.f))) {
    const body = prefix ? lines.replace(/\s+/g, " ").slice(prefix[0].length) : lines;
    const content = body.trim() || lines;
    return {
      intent: "create", confident: true,
      drafts: [{ type: "note", title: content[0].toLocaleUpperCase("tr") + content.slice(1), date: null, time: null, durationMinutes: null, project_id: matchProject(content, ctx.projects), priority: 0, recurrence: null, location: "", tags: [] }],
    };
  }

  /* Tamamlama: "afişi hallettim" */
  const done = b.f.match(DONE_VERB);
  if (done && !b.f.includes(";")) return { intent: "complete", query: b.s.slice(0, done.index!).trim() };

  /* Güncelleme: "toplantıyı yarım saat ileri al", "toplantıyı yarına ertele", "randevuyu 4'e al" */
  const shift = b.f.match(new RegExp(`^(.+?) (?:(yarim)|${N}( bucuk)?) (dakika|dk|saat|gun|hafta) (?:(ileri(?:ye)?|sonraya|one|erkene|geri(?:ye)?) (?:al|cek|at|kaydir|tasi)|(ertele|otele))[.!]?$`));
  if (shift) {
    const size = (shift[2] ? 0.5 : num(shift[3]) + (shift[4] ? 0.5 : 0)) * { dakika: 1, dk: 1, saat: 60, gun: 1440, hafta: 10080 }[shift[5] as "saat"]!;
    const back = /^(one|erkene|geri)/.test(shift[6] ?? "");
    return { intent: "update", query: b.s.slice(0, shift[1].length), shiftMinutes: Math.round(back ? -size : size), date: null, time: null };
  }
  const move = b.f.match(/^(.+) (?:al|ertele|otele|tasi|cek|kaydir)[.!]?$/);
  if (move) {
    // "<kayıt>ı <hedef gün/saat>e al": hedef kısmı tamamen tarih/saat olan ilk bölünme noktası
    const dative = new RegExp(`(^|\\s)(yarina|bugune|haftaya|${DAY_RE}(ya|ye)|(\\d{1,2}([:.]\\d{2})?|bucug)\\s?'?\\s?(e|a|ye|ya)|\\d{1,2} (${MONTHS.join("|")})'?(a|e))$`);
    for (let i = move[1].indexOf(" "); i > 0; i = move[1].indexOf(" ", i + 1)) {
      const target = move[1].slice(i + 1);
      if (!/[iu]$/.test(move[1].slice(0, i)) || !dative.test(target)) continue;
      const tb = new Buf(b.s.slice(i + 1, move[1].length));
      const at = extractWhen(tb, n, true);
      if (tb.f || !(at.date || at.time)) continue;
      // Yalnızca saat söylendiyse gün, taşınan kaydın kendi günü kalır
      const dayGiven = new RegExp(`yarin|bugun|hafta|${DAY_RE}|${MONTHS.join("|")}`).test(target);
      return { intent: "update", query: b.s.slice(0, i), shiftMinutes: null, date: dayGiven ? at.date : null, time: at.time };
    }
  }

  /* Öncelik cümlenin tamamına aittir */
  let priority: 0 | 1 | 2 = 0;
  if (b.cut(/\b(cok acil|acilen|acil|ivedi|ivedilikle)\b\s*:?/)) priority = 2;
  else if (b.cut(/\b(cok onemli|onemli)\b\s*:?(?! (?:bir )?(?:gun|tarih))/)) priority = 1;

  const drafts: Draft[] = [];
  let confident = true;
  let date: string | null = null;
  for (const part of split(b.s).slice(0, 10)) {
    const r = parseItem(part, ctx, n, { priority, date });
    drafts.push(r.draft);
    confident &&= r.confident;
    // "yarın süt al bir de kargoyu teslim et": gün sonraki işlere de geçer
    if (r.draft.date && !r.draft.recurrence && dayDiff(wall.date, r.draft.date) >= 0 && r.draft.type !== "reminder") date = r.draft.date;
  }
  if (!drafts.length) {
    const r = parseItem(lines, ctx, n, { priority, date: null });
    return { intent: "create", drafts: [r.draft], confident: false };
  }
  return { intent: "create", drafts, confident };
}

/** Taslağın mutlak anı; saat yoksa null. */
export const draftInstant = (d: Pick<Draft, "date" | "time">, tz: string) => (d.date && d.time ? fromWall(d.date, d.time, tz) : null);
