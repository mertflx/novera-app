// Scriptable (iOS) için ana ekran / kilit ekranı widget'ı iki parçadır:
//  - widgetScript: kullanıcının bir kez yapıştırdığı küçük yükleyici (adres ve erişim anahtarı burada).
//  - WIDGET_MODULE: asıl widget. Yükleyici her çalışmada /api/feed/widget ucundan alır; tasarım değişince
//    yeniden yapıştırmak gerekmez, çevrimdışıyken son indirilen kopya çalışır.
// Metinlerin içinde ters tırnak ve ${ kullanılmaz.

import type { Settings } from "./types";

/** Tek renk marka işareti (public/brand/novera-mark.svg, 60 px PNG); widget onu temaya göre boyar. */
const MARK =
  "iVBORw0KGgoAAAANSUhEUgAAADwAAAA8BAMAAADI0sRBAAAAMFBMVEVMaXH////////////////////////////////////////////////////////////6w4mEAAAAD3RSTlMA/AL9uvFHJaoTy35g4peutzkKAAAACXBIWXMAAC4jAAAuIwF4pT92AAACGklEQVQ4jX2UMWsUQRTHH4PccSrCYWE5U4hFwEC4zmaDX2BLEYQ78gVyFvkAgn2OFCkEQWzE6q6wsDONdcDOSvELyPD2wnHJ5R9md97szuyyU82+3/7/b+bNmyHyQxk6//5FyTwZygy/Te11hc9Srsyzd8zj3aL8en+UcDNYTsYZ9IULm/zFTEXi4Sk/BqA/lZ+53swbcmV+Wg0AkyunMvlYv2nYm30uKeymwtpm/4K9GuXOGQCvnanJNQ6KhcjNB1tRQK88hv7q5Wq0rKwBZL8rc8BuRf40iGFvlMfQL733/yCGLUQNe1u6q4e1GIyZ8Zh9jU64xtB/BSN7Ve7ytPZ2MRJcFkENmmK4QzMVRjYzRPcaqQHeBnPoQyJznDWxkxiP3QnEqZ3ECHbJh9NE/UQJ5vWcHkSpy2oYj6FXycoA3i1qfEhRUcrYRcDZa0oWDmSfSTBf0Y944W47JNheU7Ivtx0KeENLMWc/YTsPeEt/Qm6Z6FXIvSOpCq+n8tuvgNckqW2R+x/tjayHLYml3VxKsBA1uMbFcynQQTiGJg7V57DJJh5qmWdduF0hRLhVfkR4j/uwat6HDjyqC9yFm5etC7/lPqzSvkOM4/uEBJMKvdGJTdp4HOFWV3Ns/sj24kF9WF3moYW7sbnsxfSR+7BKrjMnOHkMUvPkKWnh40kfpvvxM5bgpKFa6rihWjg+NKaxDI9PQsBN7gCo6On9GkslFwAAAABJRU5ErkJggg==";

/** İndirme yarıda kesildiyse son satır eksik kalır; yükleyici bu satırı arar. */
const END = "// novera-widget-son";

type Palette = { bg: [string, string]; text: string; muted: string; brand: string; accent: string; danger: string; warn: string; info: string };

/** Widget temaları; Ayarlar'daki seçici de bu renkleri gösterir. "auto" uygulamanın temasını izler. */
export const WIDGET_PALETTES: Record<Exclude<Settings["widget_theme"], "auto">, Palette> = {
  dark: { bg: ["#1B2545", "#0A0F1F"], text: "#F1F5FF", muted: "#A6B1CD", brand: "#C9DCFF", accent: "#AFC8FF", danger: "#FF8F88", warn: "#E6B655", info: "#6DD3E6" },
  black: { bg: ["#000000", "#000000"], text: "#F5F5F7", muted: "#A1A1A8", brand: "#FFFFFF", accent: "#AFC8FF", danger: "#FF8F88", warn: "#E6B655", info: "#6DD3E6" },
  blue: { bg: ["#1D4FD8", "#122C86"], text: "#FFFFFF", muted: "#CBD9FF", brand: "#FFFFFF", accent: "#DCE7FF", danger: "#FFC2BD", warn: "#FFDF9A", info: "#B8F0FA" },
  violet: { bg: ["#5B2FA8", "#28134F"], text: "#FFFFFF", muted: "#D8C9F5", brand: "#FFFFFF", accent: "#E4D6FF", danger: "#FFBDB8", warn: "#FFDF9A", info: "#B8F0FA" },
  green: { bg: ["#125C4B", "#082B25"], text: "#F2FFFA", muted: "#B2D6CB", brand: "#FFFFFF", accent: "#A9F0D6", danger: "#FFB3AD", warn: "#FFDF9A", info: "#A9EAF5" },
  light: { bg: ["#FFFFFF", "#EAF0FF"], text: "#0E1530", muted: "#505B7A", brand: "#1437B8", accent: "#1437B8", danger: "#C81E1E", warn: "#9A4A08", info: "#0B6A80" },
};

const BODY = String.raw`
const KINDS = {
  lesson: { path: "/dersler", symbol: "book.fill", tone: "accent" },
  exam: { path: "/sinavlar", symbol: "doc.text.fill", tone: "warn" },
  birthday: { path: "/dogum-gunleri", emoji: "🥳", tone: "info" },
  event: { path: "/ajanda", symbol: "calendar", tone: "accent" },
  task: { path: "/gorevler", symbol: "checkmark", tone: "muted" },
};
// Logosu olmayan projenin simgesi (src/lib/project-symbol.ts); kategori değilse klasör
const SYMBOLS = {
  lesson: "book.fill", shopping: "cart.fill", health: "heart.fill", finance: "creditcard.fill",
  career: "briefcase.fill", home: "house.fill", personal: "face.smiling.fill",
};
const DAY = 86400000;
// Küçük ve orta boyda satırlar daha sıkı
const FAMILY = config.widgetFamily || "large";
const PORTRAIT = FAMILY === "extraLargePortrait";
const BIG = PORTRAIT || FAMILY === "large" || FAMILY === "extraLarge";
const PAD = PORTRAIT ? 17 : BIG ? 13 : 12, ICON = 17, GAP = 4;
const CARD_HEIGHT = PORTRAIT ? 78 : 60;
const fm = FileManager.local();
const CACHE = fm.joinPath(fm.documentsDirectory(), "novera-widget.json");

async function load() {
  const req = new Request(ORIGIN + "/api/feed?widget=1");
  req.headers = { Authorization: "Bearer " + TOKEN };
  req.timeoutInterval = 10;
  try {
    const data = await req.loadJSON();
    if (req.response.statusCode !== 200 || !data.tasks) throw new Error("feed");
    fm.writeString(CACHE, JSON.stringify(data));
    return { data: data };
  } catch (e) {
    if (req.response && req.response.statusCode === 401) {
      if (fm.fileExists(CACHE)) fm.remove(CACHE);
      return { error: "Anahtar geçersiz. Novera'dan yeni betik al." };
    }
    if (fm.fileExists(CACHE)) return { data: JSON.parse(fm.readString(CACHE)), stale: true };
    return { error: "Novera'ya ulaşılamadı." };
  }
}

const result = await load();
const feed = result.data;

// Widget'ın kendi teması; "auto" ise sitede seçilen, o da "Sistem" ise telefonun görünümü
const chosen = (feed && feed.widgetTheme) || "dark";
const theme = PALETTES[chosen === "auto" ? feed.theme : chosen];
// pick: paletten renk seçen işlev
function paint(pick, a) {
  const alpha = a === undefined ? 1 : a;
  if (theme) return new Color(pick(theme), alpha);
  return Color.dynamic(new Color(pick(PALETTES.light), alpha), new Color(pick(PALETTES.dark), alpha));
}
const role = (name, a) => paint((p) => p[name], a);

// Ana ekrana eklenmiş uygulamayı açan adres. iOS bunu belgelemez; iki biçim de Ayarlar'dan seçilebilir.
function link(path) {
  const open = (feed && feed.open) || "app";
  if (open === "browser") return ORIGIN + path;
  return "webapp://" + (open === "app_alt" ? ORIGIN : ORIGIN.replace(/^https?:\/\//, "")) + path;
}

const images = {};
function logo(id) {
  const url = id && feed.logos && feed.logos[id];
  if (!url) return null;
  if (!(id in images)) {
    const bytes = Data.fromBase64String(url.slice(url.indexOf(",") + 1));
    images[id] = bytes ? Image.fromData(bytes) : null;
  }
  return images[id];
}

const join = (parts) => parts.filter(Boolean).join(" · ");

// color boşsa (kilit ekranı) rengi iOS verir
function line(box, value, size, color, weight) {
  const t = box.addText(value);
  t.font = weight === "bold" ? Font.boldSystemFont(size) : weight ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  if (color) t.textColor = role(color);
  t.lineLimit = 1;
  return t;
}

function background() {
  const g = new LinearGradient();
  g.colors = [paint((p) => p.bg[0]), paint((p) => p.bg[1])];
  g.locations = [0, 1];
  g.startPoint = new Point(0, 0);
  g.endPoint = new Point(0.5, 1);
  return g;
}

// Proje logosu; doğum gününde emoji; yoksa kategorinin ya da türün simgesi, yumuşak bir karoda
function icon(box, r, size) {
  const image = logo(r.logo);
  if (image) {
    const i = box.addImage(image);
    i.imageSize = new Size(size, size);
    i.applyFittingContentMode();
    i.cornerRadius = size * 0.26;
    return;
  }
  const tile = box.addStack();
  tile.size = new Size(size, size);
  tile.centerAlignContent();
  if (KINDS[r.kind].emoji) {
    tile.addText(KINDS[r.kind].emoji).font = Font.systemFont(size * 0.8);
    return;
  }
  // Renkli zeminlerde proje rengi kaybolur: orada simge beyazdır
  const plain = !theme || theme === PALETTES.light || theme === PALETTES.dark || theme === PALETTES.black;
  const pick = (p) => (plain ? r.color || p[KINDS[r.kind].tone] : p.text);
  tile.cornerRadius = size * 0.26;
  tile.backgroundColor = paint(pick, 0.2);
  tile.addSpacer();
  const i = tile.addImage(SFSymbol.named(r.symbol).image);
  tile.addSpacer();
  i.imageSize = new Size(size * 0.62, size * 0.62);
  i.tintColor = paint(pick);
}

// Simge + başlık + zaman, tek satır. Satırın tamamı kendi kaydını açar.
function row(box, r, width) {
  const s = box.addStack();
  if (width) s.size = new Size(width, ICON);
  s.centerAlignContent();
  s.url = link(r.path);
  icon(s, r, ICON);
  s.addSpacer(7);
  line(s, r.text, 13, r.late && !r.when ? "danger" : "text", true);
  s.addSpacer();
  if (r.when && !width) {
    s.addSpacer(6);
    line(s, r.when, 11, r.late ? "danger" : "muted");
  }
}

function brand(box, size) {
  const i = box.addImage(Image.fromData(Data.fromBase64String(MARK)));
  i.imageSize = new Size(size, size);
  i.tintColor = role("brand");
}

function clock(iso) {
  const f = new DateFormatter();
  f.dateFormat = "HH.mm";
  return f.string(new Date(iso));
}

// iOS widget ölçüleri (nokta): [ekran yüksekliği en az, küçük/orta yükseklik, büyük yükseklik, orta/büyük genişlik]
const SIZES = [[926, 170, 382, 364], [890, 169, 379, 360], [840, 158, 354, 338], [800, 155, 345, 329], [700, 157, 351, 348], [0, 148, 321, 321]];

function feature(w, r, width) {
  const c = w.addStack();
  c.size = new Size(0, CARD_HEIGHT);
  c.setPadding(5, 10, 5, 10);
  c.centerAlignContent();
  c.cornerRadius = 13;
  c.url = link(r.path);
  const bg = new DrawContext();
  bg.size = new Size(width, CARD_HEIGHT);
  const rect = new Rect(0, 0, width, CARD_HEIGHT);
  const blue = "#1437B8";
  bg.setFillColor(new Color(blue));
  bg.fillRect(rect);
  bg.drawImageInRect(Image.fromData(Data.fromBase64String(MARK)), new Rect(width - 86, (CARD_HEIGHT - 106) / 2, 106, 106));
  bg.setFillColor(new Color(blue, 0.86));
  bg.fillRect(rect);
  c.backgroundImage = bg.getImage();
  icon(c, r, 23);
  c.addSpacer(9);
  const body = c.addStack();
  body.layoutVertically();
  const label = { lesson: "Sıradaki ders", exam: "Sıradaki sınav", event: "Sıradaki etkinlik" };
  line(body, label[r.kind] || "Sıradaki", 10).textColor = new Color("#E2ECFF");
  if (PORTRAIT) body.addSpacer(4);
  const title = line(body, r.text, PORTRAIT ? 15 : 14, null, "bold");
  title.textColor = new Color("#FFFFFF");
  title.minimumScaleFactor = 0.8;
  if (PORTRAIT) {
    title.lineLimit = 2;
    body.addSpacer(4);
  }
  line(body, join([r.when.replace(/^Bugün /, ""), r.location]), PORTRAIT ? 12 : 11, null, true).textColor = new Color("#E2ECFF");
  c.addSpacer();
}

function largeWidget(w, width, left, now, first, upcoming, overdue, undated) {
  const head = w.addStack();
  head.size = new Size(0, 18);
  head.centerAlignContent();
  brand(head, 18);
  head.addSpacer(4);
  line(head, "Novera", 15, "text", "bold");
  head.addSpacer();
  const day = new DateFormatter();
  day.locale = "tr_TR";
  day.dateFormat = "EEEE, d MMMM";
  line(head, result.stale ? "Çevrimdışı " + clock(feed.updatedAt) : day.string(now), 11, "muted");
  left -= 18;
  if (first) {
    const gap = PORTRAIT ? 10 : 6;
    w.addSpacer(gap);
    feature(w, first, width);
    left -= CARD_HEIGHT + gap;
  }

  // Gün adları beslemenin saat diliminde hazırlanır. Her bölüm yalnızca doluyken yer kaplar.
  const groups = [
    [first && first.when.startsWith("Bugün") ? "Günün devamı" : "Bugün", []],
    ["Yarın", []], ["Yaklaşan", []], ["Geciken", overdue], ["Tarihsiz görevler", undated],
  ];
  for (const r of upcoming) {
    const index = r.when.startsWith("Bugün") ? 0 : r.when.startsWith("Yarın") ? 1 : 2;
    groups[index][1].push(r);
  }
  const active = groups.filter(([, list]) => list.length);
  if (!active.length) {
    w.addSpacer();
    if (!first) line(w, "Yaklaşan bir şey yok", 13, "muted");
    return w;
  }
  // Önce tam satır; yoğun günlerde yalnızca tarihsiz görevleri çift sütuna al.
  const total = upcoming.length + overdue.length + undated.length;
  const heading = PORTRAIT ? 24 : 17;
  // Dikey görünümde esnek boşluk yalnızca bölüm başında. En az 8 puan ayır.
  const available = left - active.length * (heading + (PORTRAIT ? 8 : 0));
  const paired = !PORTRAIT && total * 18 > available && undated.length > 1;
  const sections = active.map(([name, list]) => {
    const columns = paired && list === undated ? 2 : 1;
    return { name, list, columns, count: 1, limit: Math.ceil(list.length / columns) };
  });
  const needed = sections.reduce((sum, s) => sum + s.limit, 0);
  const height = PORTRAIT
    ? Math.max(32, Math.min(44, Math.floor(available / needed)))
    : Math.max(16, Math.min(24, Math.floor(available / needed)));
  let slots = Math.floor(available / height) - sections.length;
  // Sonraki günlerin ikinci kaydından önce bugünü, yarını ve görevleri göster.
  if (PORTRAIT) {
    for (const section of sections) {
      if (section.name === "Yaklaşan") continue;
      const extra = Math.min(slots, section.limit - 1, section.list === undated ? 1 : 2);
      section.count += extra;
      slots -= extra;
    }
  }
  // Her gruba bir satır ayırdıktan sonra kalan alanı sırayla paylaştır.
  while (slots > 0 && sections.some((s) => s.count < s.limit)) {
    for (const s of sections) {
      if (slots && s.count < s.limit) { s.count++; slots--; }
    }
  }
  for (const { name, list, columns, count } of sections) {
    w.addSpacer();
    const label = w.addStack();
    label.size = new Size(0, heading);
    label.centerAlignContent();
    line(label, name, PORTRAIT ? 14 : 12, list === overdue ? "danger" : "text", "bold");
    label.addSpacer();
    const hidden = list.length - count * columns;
    if (hidden > 0 || list === undated) {
      line(label, hidden > 0 ? "+" + hidden + " daha" : list.length + " görev", 10, "muted");
    } else if (name === "Yarın") {
      day.dateFormat = "d MMMM";
      line(label, day.string(new Date(list[0].at)), 10, "muted");
    }
    for (let n = 0; n < count; n++) {
      const strip = w.addStack();
      strip.size = new Size(0, height);
      strip.centerAlignContent();
      list.slice(n * columns, (n + 1) * columns).forEach((r, col) => {
        if (col) strip.addSpacer(8);
        const cell = strip.addStack();
        cell.centerAlignContent();
        cell.url = link(r.path);
        if (columns === 2) cell.size = new Size(Math.floor((width - 8) / 2), height);
        icon(cell, r, Math.min(PORTRAIT ? 21 : 20, height - 1));
        cell.addSpacer(PORTRAIT ? 9 : 6);
        const title = line(cell, r.text, PORTRAIT ? 13 : 12, r.late ? "danger" : "text");
        if (PORTRAIT) title.lineLimit = 2;
        title.minimumScaleFactor = 0.85;
        cell.addSpacer();
        if (list === undated) {
          const check = cell.addImage(SFSymbol.named("circle").image);
          check.imageSize = new Size(13, 13);
          check.tintColor = role("muted", 0.65);
        } else {
          const when = r.when.replace(/^(Bugün|Yarın)( |$)/, "");
          cell.addSpacer(4);
          const room = r.location && r.location.replace(/^Derslik\s+/i, "");
          if (room || when) line(cell, join([room, when]), PORTRAIT ? 11 : 10, r.late ? "danger" : "muted");
        }
      });
    }
  }
  return w;
}

function build(family) {
  const w = new ListWidget();
  w.url = link("/");
  w.refreshAfterDate = new Date(Date.now() + 5 * 60 * 1000);
  const locked = family.indexOf("accessory") === 0;
  if (!locked) {
    if (BIG && theme === PALETTES.dark) w.backgroundColor = new Color("#0A0F1F");
    else w.backgroundGradient = background();
    w.setPadding(PAD, PAD, PAD, PAD);
  }
  if (!feed) {
    line(w, family === "accessoryInline" ? "Novera: veri yok" : result.error, 13, locked ? null : "muted").lineLimit = 3;
    return w;
  }

  const now = new Date();
  const midnight = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const alive = (i) => (i.allDay ? new Date(i.start).getTime() >= midnight : new Date(i.end || i.start) > now);
  // Çevrimdışı önbellekte bitmiş kayıt "sıradaki" diye gösterilmez
  const next = feed.next && alive(feed.next) ? feed.next : null;
  const symbolOf = (x, kind) => (x.project && kind !== "lesson" && kind !== "exam"
    ? SYMBOLS[feed.symbols && feed.symbols[x.project.id]] || "folder.fill" : KINDS[kind].symbol);
  const base = (x, kind) => ({
    kind: kind, text: x.title, when: x.when, color: (x.project && x.project.color) || "", symbol: symbolOf(x, kind),
    logo: x.project ? x.project.id : kind === "lesson" || kind === "exam" ? feed.school : null,
  });
  const task = (t, late) => Object.assign(base(t, "task"), { late: late, at: t.due, path: "/gorevler?gorev=" + t.id });
  const item = (i) => Object.assign(base(i, i.kind), { at: i.start, path: KINDS[i.kind].path, location: i.location });
  const same = (a, b) => a.kind === b.kind && a.title === b.title && a.start === b.start;
  const all = feed.today.concat(feed.upcoming);
  // Sıradaki kayıt dersse o günün kalan dersleri aynı kartta durur; sığmayanlar listede kalır
  const lessons = !BIG && next && next.kind === "lesson" ? all.filter((i) => i.kind === "lesson" && alive(i)
    && new Date(i.start) >= new Date(next.start) && new Date(i.start).toDateString() === new Date(next.start).toDateString()) : [];
  const card = lessons.length > 1 ? lessons.slice(0, 2) : next ? [next] : [];
  const shown = (i) => i.kind !== "task" && alive(i) && !card.some((c) => same(i, c))
    && (i.kind !== "lesson" || new Date(i.start).getTime() < midnight + 2 * DAY);

  // Yaklaşanlar tarih sırasıyla en üstte; gecikenler ve tarihsizler onların altında
  const upcoming = all.filter(shown).map(item)
    .concat(feed.tasks.today.concat(feed.tasks.later).map((t) => task(t, new Date(t.due) < now)))
    .sort((a, b) => new Date(a.at) - new Date(b.at));
  const overdue = feed.tasks.overdue.map((t) => task(t, true));
  const undated = feed.tasks.undated.map((t) => task(t, false));
  const dated = upcoming.concat(overdue);
  const rows = dated.concat(undated);

  if (family === "accessoryInline") {
    line(w, next ? join([next.when, next.title]) : rows.length ? rows[0].text : "Novera: boş", 12, null);
    return w;
  }
  if (family === "accessoryRectangular") {
    card.forEach((c, i) => line(w, i ? clock(c.start) + " " + c.title : join([c.when, c.title]), 13, null, !i));
    rows.slice(0, 3 - card.length).forEach((r) => line(w, r.text, 12, null));
    if (!card.length && !rows.length) line(w, "Yaklaşan yok", 13, null);
    return w;
  }
  if (locked) {
    line(w, String(feed.tasks.today.length + overdue.length), 20, null, "bold").centerAlignText();
    return w;
  }

  const size = SIZES.find((s) => Device.screenSize().height >= s[0]);
  // Kalan yükseklik: her öğe eklendikçe düşülür, satırlar kalana göre sayılır
  // Dikey ekran görüntüsündeki 1,62 oranından kenar güvenliği için pay bırak.
  const widgetHeight = PORTRAIT ? Math.floor(size[3] * 1.56) : size[BIG ? 2 : 1];
  let left = widgetHeight - 2 * PAD;
  const width = size[3] - 2 * PAD;
  if (BIG) return largeWidget(w, width, left, now, next && item(next), upcoming, overdue, undated);

  // Dar sütun: iki satır (sıradaki) + tek satırlar; küçük boyda iOS tek dokunma alanı verir
  if (family === "small") {
    if (result.stale) {
      line(w, "Çevrimdışı · " + clock(feed.updatedAt), 10, "muted");
      w.addSpacer(4);
      left -= 16;
    }
    card.forEach((c) => {
      line(w, c.title, 13, "text", "bold");
      line(w, join([c.when, c.location]), 11, "accent", true);
      w.addSpacer(7);
      left -= 38;
    });
    const fit = Math.max(1, Math.floor((left + GAP) / (ICON + GAP)));
    rows.slice(0, fit).forEach((r, i) => {
      if (i) w.addSpacer(GAP);
      // Başlığa yer kalsın diye zaman yazılmaz; geciken kırmızı görünür
      row(w, Object.assign({}, r, { when: "" }));
    });
    if (!rows.length && !card.length) line(w, "Yaklaşan bir şey yok", 13, "muted");
    w.addSpacer();
    return w;
  }

  // Sıradaki kayıt (ya da o günün dersleri) hafif renkli kartta
  const cardGap = 5, inset = 4;
  if (card.length) left -= card.length * ICON + (card.length - 1) * inset + 2 * inset + cardGap;
  const lines = Math.max(1, Math.floor((left + GAP) / (ICON + GAP)));

  // Hepsi tek sütuna sığmıyorsa tarihsizler ikişerli dizilir; tarihliler zamanıyla tam satırda kalır
  let pairs = 0;
  let wide = dated;
  let loose = undated;
  if (rows.length > lines) {
    pairs = Math.min(Math.ceil(undated.length / 2), Math.max(lines - dated.length, Math.max(1, Math.floor(lines / 3))));
    const space = lines - pairs;
    const first = upcoming.slice(0, Math.max(space - overdue.length, Math.ceil(space / 2)));
    wide = first.concat(overdue.slice(0, space - first.length));
    loose = undated.slice(0, pairs * 2);
  }

  if (card.length) {
    const c = w.addStack();
    c.layoutVertically();
    c.setPadding(inset, 7, inset, 8);
    c.cornerRadius = 10;
    c.backgroundColor = role("accent", 0.16);
    card.forEach((i, n) => {
      if (n) c.addSpacer(inset);
      row(c, Object.assign(item(i), { when: join([i.when, i.location]) }));
    });
    w.addSpacer(cardGap);
  }

  wide.forEach((r, i) => {
    if (i) w.addSpacer(GAP);
    row(w, r);
  });
  if (loose.length && wide.length) w.addSpacer(GAP);
  if (pairs) {
    const half = Math.floor((width - 12) / 2);
    for (let i = 0; i < loose.length; i += 2) {
      if (i) w.addSpacer(GAP);
      const s = w.addStack();
      row(s, loose[i], half);
      s.addSpacer(12);
      if (loose[i + 1]) row(s, loose[i + 1], half);
      else s.addSpacer();
    }
  } else {
    loose.forEach((r, i) => {
      if (i) w.addSpacer(GAP);
      row(w, r);
    });
  }
  if (!rows.length && !card.length) line(w, "Yaklaşan bir şey yok", 13, "muted");
  w.addSpacer();
  return w;
}

const widget = build(FAMILY);
if (config.runsInApp) await widget.presentLarge();
else Script.setWidget(widget);
`;

export const WIDGET_MODULE = `module.exports = async (ORIGIN, TOKEN) => {\nconst MARK = ${JSON.stringify(MARK)};\nconst PALETTES = ${JSON.stringify(WIDGET_PALETTES)};\n${BODY}};\n${END}\n`;

const LOADER = String.raw`
const fm = FileManager.local();
const file = fm.joinPath(fm.documentsDirectory(), "novera-widget-kod.js");
try {
  const req = new Request(ORIGIN + "/api/feed/widget");
  req.headers = { Authorization: "Bearer " + TOKEN };
  req.timeoutInterval = 10;
  const code = await req.loadString();
  if (req.response.statusCode === 200 && code.trim().endsWith(END)) fm.writeString(file, code);
} catch (e) {
  // Bağlantı yok: son indirilen kopya kullanılır
}
if (fm.fileExists(file)) {
  await importModule(file)(ORIGIN, TOKEN);
} else {
  const w = new ListWidget();
  w.addText("Novera'ya ulaşılamadı.");
  Script.setWidget(w);
}
Script.complete();
`;

export function widgetScript(url: string, token: string): string {
  const origin = url.replace(/\/+$/, "");
  return `// Novera widget'ı. Bu betik erişim anahtarını içerir; kimseyle paylaşma.\nconst ORIGIN = ${JSON.stringify(origin)};\nconst TOKEN = ${JSON.stringify(token)};\nconst END = ${JSON.stringify(END)};\n${LOADER}`;
}
