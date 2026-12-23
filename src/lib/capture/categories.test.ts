// node --test src/lib/capture/categories.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { localCategory } from "./categories.ts";
import { categorize, validateCategories } from "./categorize.ts";
import type { CaptureContext, Draft } from "./types";

const projects: CaptureContext["projects"] = [
  { id: "novera", name: "Novera", keywords: [] },
  { id: "atolye", name: "Atölye", keywords: [] },
  { id: "tiyatro", name: "Tiyatro", keywords: ["komite", "afiş", "sponsor", "dergi", "kulüp"] },
  { id: "uni", name: "Üniversite", keywords: ["ders", "sınav", "vize", "ödev"] },
  { id: "market", name: "Alışveriş", keywords: ["ekmek", "süt", "market"] },
];
const noUni = projects.filter((p) => p.id !== "uni");
const lessons = ["Genel Fizik Laboratuvarı", "Kâğıt Tasarımı ve Baskı", "Matematik I", "İstatistik"];
const find = (text: string, list = projects) => localCategory(text, list, lessons);

test("kullanıcının kendi projesi önce gelir", () => {
  assert.deepEqual(find("Sponsor mülakatı"), { project_id: "tiyatro" });
  assert.deepEqual(find("Süt al"), { project_id: "market" });
  assert.deepEqual(find("Atölye sınavı"), { project_id: "atolye" });
});

test("ders adı ve kısaltması Üniversite projesine gider, yoksa Ders açılır", () => {
  for (const text of ["Gfl proje", "Kağıt tasarımı sunum"]) {
    assert.deepEqual(find(text), { project_id: "uni" }, text);
    const made = find(text, noUni);
    assert.equal(made?.project_id, null, text);
    assert.equal(made?.category?.name, "Ders", text);
  }
});

test("hazır kategoriler", () => {
  assert.equal(find("Erasmus başvurusu")?.category?.name, "Kariyer");
  assert.equal(find("Annemi ara")?.category?.name, "Kişisel");
  assert.deepEqual(find("Annemi ara", [...projects, { id: "k", name: "kişisel", keywords: [] }]), { project_id: "k" });
  assert.equal(find("Toplantı"), null);
});

test("yapay zekâ yanıtı denetlenir", () => {
  const [own, category, unknown, bad] = validateCategories({ secimler: ["Atölye", "Kariyer", "Uydurma", 5] }, 4, projects);
  assert.deepEqual(own, { project_id: "atolye" });
  assert.equal(category?.category?.name, "Kariyer");
  assert.deepEqual([unknown, bad], [null, null]);
  for (const raw of [null, "çöp", {}, { secimler: "Atölye" }, { secimler: ["Atölye"] }]) {
    assert.deepEqual(validateCategories(raw, 2, projects), [null, null], JSON.stringify(raw));
  }
});

test("categorize yalnızca projesiz taslakları yerleştirir", async () => {
  const draft = (title: string, project_id: string | null = null): Draft => ({ type: "task", title, date: null, time: null, durationMinutes: null, project_id, priority: 0, recurrence: null, location: "", tags: [] });
  const ctx: CaptureContext = {
    settings: { timezone: "Europe/Istanbul", event_minutes: 60, event_remind_minutes: 30, task_remind_minutes: 0, ai_capture: true },
    projects,
    lessons,
    tasks: [],
    events: [],
  };
  const chosen = draft("Annemi ara", "atolye");
  const [kept, lesson, personal, open] = await categorize([chosen, draft("Gfl proje"), draft("Annemi ara"), draft("Toplantı")], ctx, false);
  assert.deepEqual(kept, chosen);
  assert.equal(lesson.project_id, "uni");
  assert.equal(personal.category?.name, "Kişisel");
  assert.deepEqual([open.project_id, open.category], [null, undefined]);
});

test("benzer köklü kelimeler yanlış kategoriye düşmez", () => {
  for (const text of ["Kiraz al", "Bursa gezisi", "Koşulları oku", "Konserve aç", "Marketing raporu"]) assert.equal(localCategory(text, []), null, text);
  assert.equal(localCategory("Kirayı öde", [])?.category?.name, "Finans");
  assert.equal(localCategory("Konsere git", [])?.category?.name, "Kişisel");
});
