// Bir sayfanın ikon adaylarını bulma ve görsel türünü tanıma (saf; ağ erişimi icon-server.ts içinde).

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

const decode = (s: string) =>
  s.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|lt|gt|quot|apos));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = parseInt(hex ?? dec, hex ? 16 : 10);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });

/** <link> etiketlerinin öznitelikleri; yorum, script ve style içindekiler sayılmaz */
function linkTags(html: string): Record<string, string>[] {
  const clean = html.replace(/<!--[\s\S]*?(?:-->|$)|<(script|style)\b[\s\S]*?(?:<\/\1\s*>|$)/gi, " ");
  const attribute = /[\s/]*([^\s"'<>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
  return Array.from(clean.matchAll(/<link(?=[\s/])/gi), (tag) => {
    const attrs: Record<string, string> = {};
    attribute.lastIndex = tag.index + tag[0].length;
    for (let m = attribute.exec(clean); m; m = attribute.exec(clean)) attrs[m[1].toLowerCase()] ??= decode(m[2] ?? m[3] ?? m[4] ?? "");
    return attrs;
  });
}

const tokens = (value = "") => value.toLowerCase().split(/\s+/).filter(Boolean);

/** Yalnızca http(s) ve data:image/ adresleri */
function resolve(href: string | undefined, base: string): string | null {
  const s = href?.trim();
  if (!s || !URL.canParse(s, base)) return null;
  const url = new URL(s, base);
  return /^https?:$/.test(url.protocol) || /^data:image\//i.test(url.href) ? url.href : null;
}

/** "16x16 32x32" → 32; "any" → sonsuz; yoksa 0 */
const largest = (sizes: unknown) =>
  Math.max(0, ...tokens(typeof sizes === "string" ? sizes : "").map((s) => (s === "any" ? Infinity : parseInt(s, 10) || 0)));

const isSvg = (url: string, type = "") => /svg/i.test(type) || /^data:image\/svg/i.test(url) || /\.svg(?:[?#]|$)/i.test(url);

/** En iyiden başlayarak: apple-touch-icon, SVG, büyük boyutlar, boyutsuzlar */
export function iconCandidates(html: string, pageUrl: string): string[] {
  const found: { url: string; rank: number; size: number }[] = [];
  for (const link of linkTags(html)) {
    const rel = tokens(link.rel);
    const apple = rel.includes("apple-touch-icon") || rel.includes("apple-touch-icon-precomposed");
    if (!apple && !rel.includes("icon")) continue;
    const url = resolve(link.href, pageUrl);
    if (!url) continue;
    const size = isSvg(url, link.type) ? Infinity : largest(link.sizes);
    found.push({ url, rank: apple ? 0 : size === Infinity ? 1 : size ? 2 : 3, size });
  }
  found.sort((a, b) => a.rank - b.rank || (a.size === b.size ? 0 : b.size - a.size));
  return [...new Set(found.map((f) => f.url))];
}

export function manifestHref(html: string, pageUrl: string): string | null {
  const link = linkTags(html).find((l) => tokens(l.rel).includes("manifest"));
  const url = resolve(link?.href, pageUrl);
  return url && /^https?:/.test(url) ? url : null;
}

/** En büyükten başlayarak; yalnızca maskable/monochrome olanlar başka seçenek varsa atlanır */
export function manifestIcons(json: unknown, manifestUrl: string): string[] {
  const icons = (json as { icons?: unknown } | null)?.icons;
  if (!Array.isArray(icons)) return [];
  const all = icons.flatMap((icon: { src?: unknown; sizes?: unknown; purpose?: unknown; type?: unknown } | null) => {
    const url = typeof icon?.src === "string" ? resolve(icon.src, manifestUrl) : null;
    if (!url) return [];
    const purpose = tokens(typeof icon?.purpose === "string" ? icon.purpose : "");
    const plain = !purpose.length || purpose.includes("any");
    return [{ url, plain, size: isSvg(url, String(icon?.type ?? "")) ? Infinity : largest(icon?.sizes) }];
  });
  const usable = all.some((i) => i.plain) ? all.filter((i) => i.plain) : all;
  usable.sort((a, b) => (a.size === b.size ? 0 : b.size - a.size));
  return [...new Set(usable.map((i) => i.url))];
}

/** Türü içeriğin ilk baytlarından tanır; görsel değilse (ör. index.html) null */
export function imageType(bytes: Uint8Array): string | null {
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  const starts = (...magic: number[]) => magic.every((b, i) => bytes[i] === b);
  if (starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "image/png";
  if (starts(0xff, 0xd8, 0xff)) return "image/jpeg";
  if (/^GIF8[79]a$/.test(ascii(0, 6))) return "image/gif";
  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") return "image/webp";
  if (starts(0, 0, 1, 0) && bytes[4] > 0) return "image/x-icon";
  if (ascii(4, 8) === "ftyp" && /avi[fs]/.test(ascii(8, 32))) return "image/avif";

  // SVG: BOM, boşluk, XML bildirimi, yorum ve doctype'tan sonra <svg gelmeli
  const text = new TextDecoder().decode(bytes.subarray(0, 65_536));
  const prolog = /\s+|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<!doctype\s+svg[^>[]*(?:\[[^\]]*\])?\s*>/iy;
  let at = 0;
  while (prolog.test(text)) at = prolog.lastIndex;
  return /^<svg[\s/>]/.test(text.slice(at, at + 5)) ? "image/svg+xml" : null;
}
