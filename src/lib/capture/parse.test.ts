import assert from "node:assert/strict";
import { test } from "node:test";
import { matchTitle, parseCapture } from "./parse.ts";
import type { Draft } from "./types";

const ctx = {
  settings: { timezone: "Europe/Istanbul", event_minutes: 60, event_remind_minutes: 30, task_remind_minutes: 0, ai_capture: true },
  projects: [
    { id: "nov", name: "Novera", keywords: [] },
    { id: "tiy", name: "Tiyatro", keywords: ["komite", "afiş", "sponsor", "sponsorluk", "film gecesi", "dergi", "kapak", "konferans salonu"] },
    { id: "uni", name: "Üniversite", keywords: ["ders", "sınav", "vize", "final", "ödev", "çalış", "istatistik"] },
    { id: "mkt", name: "Alışveriş", keywords: ["ekmek", "süt", "market", "su al"] },
  ],
};
// 22 Aralık 2026 Salı 10.00 (Istanbul)
const NOW = new Date("2026-12-22T07:00:00Z");
const LATE = new Date("2026-12-22T15:00:00Z"); // 18.00

function one(text: string, now = NOW): Draft & { confident: boolean } {
  const p = parseCapture(text, ctx, now);
  assert.equal(p.intent, "create", text);
  if (p.intent !== "create") throw new Error();
  assert.equal(p.drafts.length, 1, `${text}: ${JSON.stringify(p.drafts)}`);
  return { ...p.drafts[0], confident: p.confident };
}
function check(text: string, want: Partial<Draft & { confident: boolean }>, now = NOW) {
  const got = one(text, now);
  for (const [k, v] of Object.entries(want)) assert.deepEqual(got[k as keyof typeof got], v, `"${text}" → ${k}: ${JSON.stringify(got)}`);
}

test("kullanıcının örnekleri", () => {
  check("3 komite toplantısı", { type: "event", title: "Komite toplantısı", date: "2026-12-22", time: "15:00", project_id: "tiy", confident: true });
  check("3 komite toplantısı", { date: "2026-12-23", time: "15:00" }, LATE);
  check("Yarın saat 3 komite toplantısı", { type: "event", title: "Komite toplantısı", date: "2026-12-23", time: "15:00", project_id: "tiy", confident: true });
  check("Yarın 3 komite toplantısı", { type: "event", title: "Komite toplantısı", date: "2026-12-23", time: "15:00" });
  check("yarın afiş yap", { type: "task", title: "Afiş yap", date: "2026-12-23", time: null, project_id: "tiy", confident: true });
  check("ekmek al", { type: "task", title: "Ekmek al", date: null, time: null, project_id: "mkt", priority: 0, confident: true });
  check("cuma 6 film gecesi konferans salonu", { type: "event", title: "Film gecesi", date: "2026-12-25", time: "18:00", location: "Konferans salonu", project_id: "tiy", confident: true });
  check("2 saat sonra çamaşırları çıkar", { type: "reminder", title: "Çamaşırları çıkar", date: "2026-12-22", time: "12:00", confident: true });
  check("pazartesi istatistik çalış", { type: "task", title: "İstatistik çalış", date: "2026-12-28", time: null, project_id: "uni" });
  check("her ayın 15inde kirayı öde", { type: "task", title: "Kirayı öde", date: "2027-01-15", recurrence: "FREQ=MONTHLY;BYMONTHDAY=15", project_id: null, confident: true });
  check("not al dergi kapağında lacivert kullanabiliriz", { type: "note", title: "Dergi kapağında lacivert kullanabiliriz", project_id: "tiy" });
  check("akşam 8 gibi spor yap", { type: "task", title: "Spor yap", date: "2026-12-22", time: "20:00", confident: true });
  check("çok acil sponsorluk afişini bitir", { type: "task", title: "Sponsorluk afişini bitir", priority: 2, date: null, project_id: "tiy", confident: true });
});

test("birden fazla kayıt", () => {
  const p = parseCapture("yarın süt al bir de kargoyu teslim et", ctx, NOW);
  assert.ok(p.intent === "create" && p.confident);
  assert.deepEqual(p.drafts.map((d) => [d.title, d.date, d.project_id]), [["Süt al", "2026-12-23", "mkt"], ["Kargoyu teslim et", "2026-12-23", null]]);
  const q = parseCapture("ekmek al ve faturayı öde", ctx, NOW);
  assert.ok(q.intent === "create" && q.drafts.length === 2);
  check("ekmek ve süt al", { title: "Ekmek ve süt al" });
  const r = parseCapture("ekmek al\nannemi ara", ctx, NOW);
  assert.ok(r.intent === "create" && r.drafts.length === 2);
});

test("güncelleme ve tamamlama", () => {
  assert.deepEqual(parseCapture("toplantıyı yarım saat ileri al", ctx, NOW), { intent: "update", query: "toplantıyı", shiftMinutes: 30, date: null, time: null });
  assert.deepEqual(parseCapture("komite toplantısını 1 saat öne al", ctx, NOW), { intent: "update", query: "komite toplantısını", shiftMinutes: -60, date: null, time: null });
  assert.deepEqual(parseCapture("toplantıyı 2 gün ertele", ctx, NOW), { intent: "update", query: "toplantıyı", shiftMinutes: 2880, date: null, time: null });
  assert.deepEqual(parseCapture("toplantıyı yarına ertele", ctx, NOW), { intent: "update", query: "toplantıyı", shiftMinutes: null, date: "2026-12-23", time: null });
  assert.deepEqual(parseCapture("toplantıyı 4'e al", ctx, NOW), { intent: "update", query: "toplantıyı", shiftMinutes: null, date: null, time: "16:00" });
  assert.deepEqual(parseCapture("afişi hallettim", ctx, NOW), { intent: "complete", query: "afişi" });
  assert.ok(matchTitle("afişi", "Afiş yap") >= 0.5);
  assert.ok(matchTitle("toplantıyı", "Komite toplantısı") >= 0.5);
  assert.ok(matchTitle("afişi", "Kirayı öde") < 0.5);
  assert.ok(matchTitle("kitabı", "Kitap oku") >= 0.5);
});

test("tarih biçimleri", () => {
  check("15 ocak dişçi randevusu 14:30", { type: "event", title: "Dişçi randevusu", date: "2027-01-15", time: "14:30" });
  check("15.01.2027 raporu gönder", { date: "2027-01-15", title: "Raporu gönder", time: null });
  check("haftaya cuma ödevi teslim et", { date: "2027-01-01", title: "Ödevi teslim et" });
  check("hafta sonu odayı topla", { date: "2026-12-26", title: "Odayı topla" });
  check("öbür gün annemi ara", { date: "2026-12-24", title: "Annemi ara" });
  check("3 gün sonra kitabı iade et", { date: "2026-12-25", title: "Kitabı iade et" });
  check("salı 9'da berber", { date: "2026-12-22", title: "Berber" });
  check("her pazartesi 19:00 İngilizce kursu", { type: "event", date: "2026-12-28", time: "19:00", recurrence: "FREQ=WEEKLY;BYDAY=MO", title: "İngilizce kursu" });
  check("her gün ilaç al", { date: "2026-12-22", recurrence: "FREQ=DAILY", title: "İlaç al" });
  check("her sabah 7'de koş", { date: "2026-12-23", time: "07:00", recurrence: "FREQ=DAILY", title: "Koş" });
  check("yarın 14-16 seminer", { type: "event", date: "2026-12-23", time: "14:00", durationMinutes: 120, title: "Seminer" });
  check("cumaya kadar raporu bitir", { date: "2026-12-25", title: "Raporu bitir" });
});

test("saat biçimleri", () => {
  check("yarın sabah 9 toplantı", { time: "09:00", title: "Toplantı" });
  check("yarın 3 buçukta görüşme", { time: "15:30", title: "Görüşme" });
  check("yarın saat üç komite toplantısı", { time: "15:00", title: "Komite toplantısı" });
  check("yarın 15.00 komite toplantısı", { time: "15:00", date: "2026-12-23", title: "Komite toplantısı" });
  check("bu akşam film izle", { date: "2026-12-22", time: null });
  check("yarım saat sonra fırını kapat", { type: "reminder", time: "10:30", title: "Fırını kapat" });
  check("yarın 9'da çöpü çıkarmayı hatırlat", { type: "reminder", time: "09:00", date: "2026-12-23", title: "Çöpü çıkar" });
});

test("yanlış pozitif yok", () => {
  check("3 ekmek al", { title: "3 ekmek al", time: null, date: null });
  check("pazara git", { title: "Pazara git", date: null });
  check("düğün davetiyesi yaz", { date: null, title: "Düğün davetiyesi yaz" });
  check("Vize 2 notlarını oku", { title: "Vize 2 notlarını oku", time: null });
  check("süt", { title: "Süt", type: "task", date: null });
  check("toplantı için sunum hazırla", { type: "task", title: "Toplantı için sunum hazırla" });
  check("yarın 10 sayfa oku", { title: "10 sayfa oku", date: "2026-12-23", time: null });
  check("İzmir biletini al", { title: "İzmir biletini al" });
});

test("yazım hatası ve belirsizlik", () => {
  check("yarn 3 komite toplntısı", { type: "event", date: "2026-12-23", time: "15:00", project_id: "tiy", confident: false });
  check("pazrtesi istatistik calis", { date: "2026-12-28", project_id: "uni" });
  assert.equal(one("yarın 10 rapor gönder").confident, false);
  assert.equal(one("cumaya yetişmesi gereken sunum var onun için perşembe akşamı 2 saat çalışayım").confident, false);
});

test("sesli dikte biçimleri", () => {
  check("yarın üçte toplantı", { type: "event", time: "15:00", title: "Toplantı" });
  check("yarın saat 3'te komite toplantısı var.", { type: "event", time: "15:00", title: "Komite toplantısı" });
  check("akşama kadar raporu bitir", { date: "2026-12-22", time: null, title: "Raporu bitir" });
  check("fikir: dergi kapağı lacivert olsun", { type: "note", title: "Dergi kapağı lacivert olsun", project_id: "tiy" });
  assert.deepEqual(parseCapture("dişçi randevusunu perşembe 14:00'e taşı", ctx, NOW), { intent: "update", query: "dişçi randevusunu", shiftMinutes: null, date: "2026-12-24", time: "14:00" });
  check("sütü al", { type: "task", title: "Sütü al" });
});
