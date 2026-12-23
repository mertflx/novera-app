// node --test src/lib/mcp/manage.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { fromWall } from "../capture/time.ts";
import type { Holding, Quote, Subscription } from "../types";
import { dbMessage, InputError, MANAGE_TOOLS, parseWrite } from "./manage.ts";
import { birthdaysView, portfolio, subscriptionsView } from "./views.ts";

const TZ = "Europe/Istanbul";
const ID = "11111111-2222-3333-4444-555555555555";
const values = (name: string, args: Record<string, unknown>) => parseWrite(name, args).values(TZ);
const rejects = (name: string, args: Record<string, unknown>, pattern: RegExp) =>
  assert.throws(() => parseWrite(name, args), (e: unknown) => e instanceof InputError && pattern.test(e.message));

test("işlem, kimlik ve bilinmeyen alan denetlenir", () => {
  rejects("novera_sinav_duzenle", { islem: "kaldir" }, /islem/);
  rejects("novera_sinav_duzenle", { islem: "sil" }, /id gerekli/);
  rejects("novera_sinav_duzenle", { islem: "ekle", id: ID, ad: "Mat", tarih: "2027-01-05" }, /id verilmez/);
  rejects("novera_sinav_duzenle", { islem: "guncelle", id: ID }, /en az bir alan/);
  rejects("novera_sinav_duzenle", { islem: "ekle", ad: "Mat", tarih: "2027-01-05", user_id: ID }, /Bilinmeyen alan: user_id/);
  rejects("novera_sinav_duzenle", { islem: "ekle", ad: "Mat" }, /gerekli: tarih/);
  assert.deepEqual(parseWrite("novera_sinav_duzenle", { islem: "sil", id: ID }).values(TZ), {});
});

test("tarih, saat ve doğum günü gerçek olmalı", () => {
  rejects("novera_sinav_duzenle", { islem: "ekle", ad: "Mat", tarih: "2027-02-30" }, /YYYY-MM-DD/);
  rejects("novera_ders_duzenle", { islem: "ekle", ad: "Mat", gun: 1, baslangic: "9:00", bitis: "10:00" }, /baslangic HH:MM/);
  rejects("novera_ders_duzenle", { islem: "ekle", ad: "Mat", gun: 1, baslangic: "10:00", bitis: "09:00" }, /sonra/);
  rejects("novera_ders_duzenle", { islem: "ekle", ad: "Mat", gun: 8, baslangic: "09:00", bitis: "10:00" }, /1 ile 7/);
  rejects("novera_dogum_gunu_duzenle", { islem: "ekle", ad: "Ali", gun: 31, ay: 4 }, /gerçek/);
  rejects("novera_dogum_gunu_duzenle", { islem: "ekle", ad: "Ali", gun: 29, ay: 2, yil: 2001 }, /gerçek/);
  assert.deepEqual(values("novera_dogum_gunu_duzenle", { islem: "ekle", ad: " Ali ", gun: 29, ay: 2 }), { name: "Ali", day: 29, month: 2 });
});

test("yalnızca verilen alanlar gönderilir, null temizler", () => {
  assert.deepEqual(values("novera_dogum_gunu_duzenle", { islem: "guncelle", id: ID, yil: null, not: "" }), { year: null, note: "" });
  rejects("novera_dogum_gunu_duzenle", { islem: "guncelle", id: ID, gun: null }, /null/);
});

test("portföy: sembol, fon ve adet kuralları", () => {
  assert.deepEqual(values("novera_portfoy_duzenle", { islem: "ekle", sembol: "thyao.is", adet: 5 }), { symbol: "THYAO.IS", quantity: 5, snapshot_value: null });
  assert.deepEqual(values("novera_portfoy_duzenle", { islem: "ekle", sembol: "FON.TMG", fon_degeri: 100 }), { symbol: "FON.TMG", snapshot_value: 100 });
  rejects("novera_portfoy_duzenle", { islem: "ekle", sembol: "AAPL" }, /adet gerekli/);
  rejects("novera_portfoy_duzenle", { islem: "ekle", sembol: "AAPL", adet: -1 }, /sıfırdan büyük/);
  rejects("novera_portfoy_duzenle", { islem: "ekle", sembol: "AAPL", adet: 1, fon_degeri: 5 }, /FON/);
});

test("etkinlik ve görev yerel saati dönüştürür", () => {
  assert.deepEqual(values("novera_etkinlik_duzenle", { islem: "ekle", baslik: "Toplantı", tarih: "2026-12-23", saat: "15:00", bitis_saati: "16:30" }), {
    title: "Toplantı", starts_at: fromWall("2026-12-23", "15:00", TZ), ends_at: fromWall("2026-12-23", "16:30", TZ),
  });
  rejects("novera_etkinlik_duzenle", { islem: "guncelle", id: ID, saat: "15:00" }, /birlikte/);
  assert.deepEqual(values("novera_gorev_duzenle", { islem: "ekle", baslik: "Ödev", tarih: "2026-12-23", durum: "bitti" }), {
    title: "Ödev", status: "done", due_at: fromWall("2026-12-23", "23:59", TZ),
  });
  assert.deepEqual(values("novera_gorev_duzenle", { islem: "guncelle", id: ID, tarih: null }), { due_at: null });
  rejects("novera_gorev_duzenle", { islem: "guncelle", id: ID, saat: "10:00" }, /tarih de/);
});

test("not ve araç tanımları", () => {
  rejects("novera_not_duzenle", { islem: "ekle" }, /baslik ya da icerik/);
  assert.equal(MANAGE_TOOLS.length, 10);
  for (const t of MANAGE_TOOLS) assert.equal(t.annotations.destructiveHint, true);
  assert.equal(dbMessage({ code: "P0002" }).startsWith("Kayıt bulunamadı"), true);
});

test("proje linki ve hediye fikri", () => {
  assert.deepEqual(values("novera_proje_linki_duzenle", { islem: "ekle", ad: "Edit", link: "site.vercel.app/edit" }), { title: "Edit", url: "https://site.vercel.app/edit" });
  rejects("novera_proje_linki_duzenle", { islem: "ekle", ad: "Edit" }, /gerekli: link/);
  rejects("novera_proje_linki_duzenle", { islem: "ekle", ad: "Edit", link: "javascript:alert(1)" }, /web adresi/);
  assert.deepEqual(values("novera_hediye_duzenle", { islem: "ekle", baslik: "Kolye", fiyat: 1250, para_birimi: "try" }), { title: "Kolye", price: 1250, currency: "TRY" });
  assert.deepEqual(values("novera_hediye_duzenle", { islem: "guncelle", id: ID, link: null, fiyat: null }), { url: null, price: null });
});

test("portföy toplamları fonları katmaz, maliyet eksikse kâr yok", () => {
  const h = (symbol: string, quantity: number | null, avg_cost: number | null, snapshot_value: number | null = null): Holding => ({ id: symbol, symbol, name: "", quantity, avg_cost, snapshot_value, created_at: "" });
  const q = (symbol: string, price: number, weekAgoClose: number | null): Quote => ({ symbol, name: symbol, price, previousClose: price - 1, weekAgoClose, currency: "TRY" });
  const quotes = { A: q("A", 10, 8), B: q("B", 20, null) };
  const one = portfolio([h("A", 2, 7), h("FON.TMG", null, null, 500)], quotes);
  assert.deepEqual(one.totals, [{ currency: "TRY", value: 20, dayChange: 2, weekChange: 4, cost: 14, profit: 6 }]);
  assert.equal(one.holdings[1].value, 500);
  const two = portfolio([h("A", 2, 7), h("B", 1, null)], quotes);
  assert.deepEqual(two.totals, [{ currency: "TRY", value: 40, dayChange: 3, weekChange: null, cost: null, profit: null }]);
});

test("doğum günleri sıradaki tarihe göre dizilir", () => {
  const b = (name: string, month: number, day: number) => ({ id: name, name, month, day, year: 2000, note: "" });
  const view = birthdaysView([b("Ocak", 1, 1), b("Bugün", 12, 22)], new Date(fromWall("2026-12-22", "10:00", TZ)), TZ);
  assert.match(view.text, /^- Bugün .*bugün.*\n- Ocak .*10 gün sonra.*27 yaşında/);
});

test("abonelik: alan çevirisi, site tahmini ve denetimler", () => {
  const add = (extra: Record<string, unknown> = {}) => values("novera_abonelik_duzenle", { islem: "ekle", ad: "Netflix", tutar: 149.994, yenilenme_tarihi: "2026-12-28", ...extra });
  assert.deepEqual(add({ para_birimi: "usd", donem: "uc_aylik", etkin: false, not: "aile" }), {
    name: "Netflix", amount: 149.99, currency: "USD", cycle: "quarterly", renews_on: "2026-12-28", active: false, note: "aile", url: "https://netflix.com/",
  });
  assert.equal(add({ link: "netflix.com/tr" }).url, "https://netflix.com/tr");
  assert.equal(add({ ad: "Spor salonu" }).url, undefined);
  rejects("novera_abonelik_duzenle", { islem: "ekle", ad: "X", tutar: 1, yenilenme_tarihi: "2027-01-01", para_birimi: "tl" }, /para_birimi/);
  rejects("novera_abonelik_duzenle", { islem: "ekle", ad: "X" }, /gerekli: tutar, yenilenme_tarihi/);
  rejects("novera_abonelik_duzenle", { islem: "guncelle", id: ID, tutar: 0.001 }, /tutar/);
  rejects("novera_abonelik_duzenle", { islem: "guncelle", id: ID, tutar: 1e10 }, /tutar/);
  assert.deepEqual(values("novera_abonelik_duzenle", { islem: "guncelle", id: ID, ad: "Netflix" }), { name: "Netflix" });
});

test("abonelik listesi: sıralama, TL karşılığı ve toplamlar", () => {
  const s = (name: string, amount: number, currency: string, renews_on: string, active = true): Subscription => ({ id: name, name, url: null, amount, currency, cycle: "monthly", renews_on, active, note: "", created_at: "" });
  const data = { links: [], gifts: [], timezone: TZ, subscriptions: [s("Eski", 50, "TRY", "2026-01-01", false), s("Netflix", 100, "TRY", "2026-11-28"), s("ChatGPT", 10, "USD", "2026-12-23"), s("Figma", 5, "EUR", "2027-01-10")] };
  const view = subscriptionsView(data, new Date(fromWall("2026-12-23", "10:00", TZ)), { USD: 43 });
  assert.equal(view.text, [
    "- ChatGPT · 10 USD / ay · ≈ 430 TRY · sıradaki 2026-12-23 (bugün) (id: ChatGPT)",
    "- Netflix · 100 TRY / ay · sıradaki 2026-12-28 (5 gün sonra) (id: Netflix)",
    "- Figma · 5 EUR / ay · sıradaki 2027-01-10 (18 gün sonra) (id: Figma)",
    "- Eski · 50 TRY / ay · durduruldu (id: Eski)",
    "Aylık ortalama: 530 TRY",
    "Yıllık: 6.360 TRY",
    "30 gün içinde ödenecek: 530 TRY",
    "Kuru alınamadığı için toplama katılmayan: EUR",
  ].join("\n"));
  assert.deepEqual(view.data.totals, { monthly: 530, yearly: 6360, next30: 530, missing: ["EUR"] });
});
