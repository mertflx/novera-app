import assert from "node:assert/strict";
import { test } from "node:test";
import { WIDGET_MODULE, WIDGET_PALETTES, widgetScript } from "./widget-script.ts";

// Scriptable'ın yerine geçen en küçük taklit: betik her boyda hatasız çalışmalı, satırlar doğru kaydı açmalı.
type Picture = { source: unknown; fitted: boolean; cornerRadius?: number };
type Box = { texts: string[]; urls: string[]; boxes: Box[]; images: Picture[];
  size?: { height: number }; gaps: (number | undefined)[]; padding: number[] };
const pictures = (b: Box): Picture[] => [...b.images, ...b.boxes.flatMap(pictures)];
const texts = (b: Box): string[] => [...b.texts, ...b.boxes.flatMap(texts)];
const urls = (b: Box): string[] => [...b.urls, ...b.boxes.flatMap(urls)];

async function run(family: string, feed: unknown, status = 200, offline = false) {
  let shown: Box | null = null;
  class Stack {
    texts: string[] = [];
    urls: string[] = [];
    boxes: Stack[] = [];
    set url(v: string) { this.urls.push(v); }
    addText(v: string) { assert.equal(typeof v, "string"); this.texts.push(v); return { centerAlignText() {} }; }
    addStack() { const s = new Stack(); this.boxes.push(s); return s; }
    images: Picture[] = [];
    addImage(source: unknown) {
      const picture = { source, fitted: false, applyFittingContentMode() { this.fitted = true; } };
      this.images.push(picture);
      return picture;
    }
    gaps: (number | undefined)[] = [];
    padding: number[] = [];
    addSpacer(length?: number) { this.gaps.push(length); }
    setPadding(...values: number[]) { this.padding = values; }
    layoutVertically() {} centerAlignContent() {}
  }
  const font = () => ({});
  const files = new Map<string, string>(offline ? [["novera-widget-kod.js", WIDGET_MODULE], ["novera-widget.json", JSON.stringify(feed)]] : []);
  const env = {
    Color: Object.assign(class {}, { dynamic: () => ({}) }),
    Size: class {
      height: number;
      constructor(_: number, height: number) { this.height = height; }
    },
    Point: class {}, LinearGradient: class {}, ListWidget: Stack,
    Font: { boldSystemFont: font, semiboldSystemFont: font, systemFont: font },
    DateFormatter: class { string() { return "10:00"; } },
    Rect: class {}, DrawContext: class { setFillColor() {} fillRect() {} drawImageInRect() {} getImage() { return {}; } },
    Data: { fromBase64String: (v: string) => v }, Image: { fromData: (v: string) => v }, SFSymbol: { named: () => ({ image: {} }) },
    Device: { screenSize: () => ({ height: 844 }) },
    FileManager: { local: () => ({
      joinPath: (_: string, name: string) => name, documentsDirectory: () => "", writeString: (f: string, v: string) => files.set(f, v),
      fileExists: (f: string) => files.has(f), remove: (f: string) => files.delete(f), readString: (f: string) => files.get(f),
    }) },
    Request: class {
      response = { statusCode: status };
      url: string;
      constructor(url: string) { this.url = url; }
      async loadString() { if (offline) throw new Error("bağlantı yok"); return WIDGET_MODULE; }
      async loadJSON() { if (offline) throw new Error("bağlantı yok"); return feed; }
    },
    config: { widgetFamily: family, runsInApp: false },
    Script: { setWidget: (w: Box) => { shown = w; }, complete() {} },
  };
  const evaluate = (code: string, extra: object) => {
    const all = { ...env, ...extra };
    return new Function(...Object.keys(all), code)(...Object.values(all));
  };
  const importModule = (file: string) => {
    const mod = { exports: null };
    evaluate(files.get(file)!, { module: mod, importModule });
    return mod.exports;
  };
  await evaluate(`return (async () => {${widgetScript("https://ornek.test/", "nvr_x")}\n})()`, { importModule });
  assert.ok(shown);
  return shown as Box;
}

const soon = new Date(Date.now() + 3_600_000).toISOString();
const later = new Date(Date.now() + 7_200_000).toISOString();
const item = { kind: "lesson", title: "İstatistik", when: "Bugün 13.00", start: soon, end: later, allDay: false, location: "A101", project: null };
const task = (id: string, title: string) => ({ id, title, when: "Bugün", due: soon, project: { id: "p", name: "Okul", color: "#60A5FA" } });
const feed = {
  theme: "dark", school: "p", logos: { p: "data:image/png;base64,AA==" },
  updatedAt: soon, next: item, today: [item], upcoming: [{ ...item, kind: "exam", title: "Vize", start: later }],
  tasks: { overdue: [task("a", "Geciken")], today: [task("b", "Rapor")], later: [], undated: [task("c", "Kitap")] },
};
const none = { updatedAt: soon, next: null, today: [], upcoming: [], tasks: { overdue: [], today: [], later: [], undated: [] } };
const FAMILIES = ["small", "medium", "large", "extraLarge", "extraLargePortrait", "accessoryInline", "accessoryRectangular", "accessoryCircular"];

test("her boyda dolu, boş ve hatalı veriyle çalışır", async () => {
  for (const f of FAMILIES) {
    assert.ok(texts(await run(f, feed)).length, f);
    assert.ok(texts(await run(f, none)).length, f);
    assert.ok(texts(await run(f, {}, 401)).length, f);
  }
});

test("uzun dikey widget iki dersi aynı karta sıkıştırmaz, görevleri tam satır gösterir", async () => {
  const undated = ["GitHub hesabını bağla", "Atölye sunumunu hazırla"].map((title, i) =>
    ({ ...task(String(i), title), due: null, when: "" }));
  const w = await run("extraLargePortrait", {
    ...feed, widgetTheme: "blue",
    today: [item, { ...item, title: "Genel Biyoloji", location: "Derslik 101" },
      { ...item, kind: "event", title: "Komite toplantısı" }],
    upcoming: ["Kâğıt Tasarımı ve Baskı", "Temel Kimya I"].map(title =>
      ({ ...item, title, when: "Yarın 12.05" })),
    tasks: { ...none.tasks, undated },
  });
  const shown = texts(w);
  for (const label of ["Novera", "Sıradaki ders", "Günün devamı", "Genel Biyoloji",
    "Yarın", "Tarihsiz görevler", "2 görev", ...undated.map(t => t.title)]) {
    assert.equal(shown.filter(t => t === label).length, 1, label);
  }
  assert.equal(w.boxes.filter(b => urls(b).some(u => u.includes("gorev="))).length, 2);
});

test("yoğun dikey ajandada kenarlar korunur ve satır başına esnek boşluk eklenmez", async () => {
  const events = (count: number, when: string) => Array.from({ length: count }, (_, i) =>
    ({ ...item, kind: "event", title: when.split(" ")[0] + " etkinlik " + (i + 1), when }));
  const undated = Array.from({ length: 9 }, (_, i) => ({ ...task(String(i), "Görev " + i), when: "", due: null }));
  const w = await run("extraLargePortrait", {
    ...feed, today: [item, ...events(2, "Bugün 14.40")],
    upcoming: [...events(3, "Yarın 12.05"), ...events(7, "Cuma 13.00")],
    tasks: { ...none.tasks, undated },
  });
  const [top, , bottom] = w.padding;
  const fixed = w.boxes.reduce((sum, b) => sum + b.size!.height, top + bottom);
  const gaps = w.gaps.reduce<number>((sum, gap) => sum + (gap ?? 8), 0);
  assert.ok(fixed + gaps <= 338 * 1.56, String(fixed + gaps));
  assert.ok(top >= 17 && bottom >= 17);
  assert.ok(w.gaps.filter(gap => gap === undefined).length <= 4);
  assert.ok(texts(w).includes("Yarın etkinlik 3"));
  assert.ok(texts(w).includes("Görev 1"));
});

test("orta boyda sıradaki kayıt bir kez görünür, satırlar kendi kaydını açar", async () => {
  const w = await run("medium", feed);
  assert.equal(texts(w).filter((t) => t === "İstatistik").length, 1);
  assert.ok(urls(w).includes("webapp://ornek.test/gorevler?gorev=a"));
  assert.ok(urls(w).includes("webapp://ornek.test/dersler"));
});

test("yaklaşanlar gecikenlerin ve tarihsizlerin üstünde, tarih sırasıyla", async () => {
  const shown = texts(await run("large", feed));
  const order = ["Rapor", "Vize", "Geciken", "Kitap"].map((t) => shown.indexOf(t));
  assert.ok(!order.includes(-1), shown.join("|"));
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
});

test("çok görev varken tarihsizler ikişerli dizilir, sığmayan sayılır", async () => {
  const undated = Array.from({ length: 30 }, (_, i) => ({ ...task("u" + i, "Görev " + i), due: null, when: "" }));
  const many = { ...feed, tasks: { ...feed.tasks, undated } };
  const count = async (f: string) => texts(await run(f, many)).filter((t) => t.startsWith("Görev ")).length;
  assert.ok((await count("small")) >= 1);
  assert.ok((await count("medium")) >= 4);
  assert.ok((await count("large")) >= 14);
  assert.ok(texts(await run("large", many)).some((t) => /\+\d+ daha/.test(t)));
  assert.ok(texts(await run("large", many)).includes("Geciken"));
});

test("dokunma adresi seçime göre: uygulama, ikinci yöntem, tarayıcı", async () => {
  const first = async (open?: string) => urls(await run("large", { ...feed, open }))[0];
  assert.equal(await first(), "webapp://ornek.test/");
  assert.equal(await first("app_alt"), "webapp://https://ornek.test/");
  assert.equal(await first("browser"), "https://ornek.test/");
});

test("her tema çalışır", async () => {
  for (const widgetTheme of ["auto", ...Object.keys(WIDGET_PALETTES)]) {
    for (const theme of ["light", "system", null]) assert.ok(texts(await run("large", { ...feed, widgetTheme, theme })).length);
  }
});

test("bağlantı yokken son indirilen kod ve veri kullanılır", async () => {
  const shown = texts(await run("large", feed, 200, true));
  assert.ok(shown.includes("Rapor"));
  assert.ok(shown.some((t) => t.startsWith("Çevrimdışı")));
});

test("sıradaki ders ve günün diğer dersleri yalnızca bir kez görünür", async () => {
  const second = { ...item, title: "Biyoloji", start: later, end: later.replace(/^\d{4}/, (y) => String(Number(y) + 1)) };
  const day = new Date(soon).toDateString() === new Date(later).toDateString();
  for (const f of ["small", "medium", "large"]) {
    const shown = texts(await run(f, { ...feed, today: [item, second] }));
    assert.equal(shown.filter((t) => t === "İstatistik").length, 1, f);
    if (day) assert.equal(shown.filter((t) => t === "Biyoloji").length, 1, f);
  }
});

test("büyük widget dört etkinlik yanında beş görevi gösterir ve proje logosunu sığdırır", async () => {
  const undated = Array.from({ length: 5 }, (_, i) => ({
    ...task(String(i), "İş " + i), when: "", due: null, project: { id: "v", name: "Atölye" },
  }));
  const w = await run("large", {
    ...feed, logos: { ...feed.logos, v: "data:image/png;base64,Vg==" },
    today: [item, { ...item, title: "Biyoloji" }, { ...item, kind: "event", title: "Komite" }],
    upcoming: ["Kâğıt Tasarımı", "Kimya"].map(title => ({ ...item, title, when: "Yarın 12.05" })),
    tasks: { ...none.tasks, undated },
  });
  const shown = texts(w);
  for (const title of ["Novera", "Sıradaki ders", "Günün devamı", "Biyoloji", "Komite", "Yarın", "Kâğıt Tasarımı", "Kimya", "5 görev"]) {
    assert.ok(shown.includes(title), title);
  }
  const logos = pictures(w).filter(i => i.source === "Vg==");
  assert.equal(logos.length, 5);
  assert.ok(logos.every(i => i.fitted));
  assert.equal(urls(w).filter(u => u.includes("gorev=")).length, 5);
});

test("doğum gününde emoji çıkar", async () => {
  const birthday = { ...item, kind: "birthday", title: "Örnek Kişi doğum günü", allDay: true };
  assert.ok(texts(await run("large", { ...feed, upcoming: [birthday] })).includes("🥳"));
});
