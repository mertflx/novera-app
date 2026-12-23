// Ürün sayfasının HTML'inden fiyat okuma (saf; ağ erişimi price-server.ts içinde).

export type Price = { price: number; currency: string };

/** "1.249,90", "1,249.90", "1249.9", "₺1.250" → sayı */
export function parseAmount(raw: unknown): number | null {
  if (typeof raw === "number") return Number.isFinite(raw) && raw > 0 ? raw : null;
  if (typeof raw !== "string") return null;
  let s = raw.replace(/[^\d.,]/g, "").replace(/^[.,]+|[.,]+$/g, "");
  if (!s) return null;
  const last = Math.max(s.lastIndexOf(","), s.lastIndexOf("."));
  if (last >= 0) {
    const sep = s[last];
    const both = s.includes(",") && s.includes(".");
    const single = s.indexOf(sep) === last;
    // Son ayırıcının ardında tam üç hane varsa ve tek tür ayırıcı kullanıldıysa binliktir
    const thousands = !both && (!single || s.length - last - 1 === 3);
    s = thousands ? s.replace(/[.,]/g, "") : `${s.slice(0, last).replace(/[.,]/g, "")}.${s.slice(last + 1)}`;
  }
  const n = Number(s);
  return Number.isFinite(n) && n > 0 && n < 1e10 ? Math.round(n * 100) / 100 : null;
}

const currencyOf = (v: unknown) => {
  const s = typeof v === "string" ? v.trim().toUpperCase() : "";
  if (s === "TL" || s === "₺" || !s) return "TRY";
  return /^[A-Z]{3}$/.test(s) ? s : "TRY";
};

const decode = (s: string) => s.replace(/&quot;|&#34;/g, '"').replace(/&#39;|&#x27;/gi, "'").replace(/&amp;/g, "&");

type Node = Record<string, unknown>;
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : v == null ? [] : [v]);
const isType = (n: Node, name: RegExp) => list(n["@type"]).some((t) => typeof t === "string" && name.test(t));

function fromOffer(offers: unknown): Price | null {
  for (const o of list(offers) as Node[]) {
    if (typeof o !== "object" || o === null) continue;
    const specs = list(o.priceSpecification) as Node[];
    for (const c of [o, ...specs]) {
      const price = parseSchema(c?.price ?? c?.lowPrice);
      if (price) return { price, currency: currencyOf(c.priceCurrency ?? o.priceCurrency) };
    }
    const nested = fromOffer(o.offers);
    if (nested) return nested;
  }
  return null;
}

/** schema.org ve meta etiketlerinde nokta ondalıktır ("1249.900" = 1249,9); değilse genel okuma */
function parseSchema(raw: unknown): number | null {
  const s = typeof raw === "string" ? raw.trim() : raw;
  return typeof s === "string" && /^\d+(\.\d+)?$/.test(s) ? parseAmount(Number(s)) : parseAmount(s);
}

/** Yalnızca ana ürünler: benzer ürün listelerine inilmez */
function fromJsonLd(root: unknown): Price | null {
  const queue = list(root);
  for (let i = 0; i < queue.length && i < 200; i++) {
    const n = queue[i];
    if (Array.isArray(n)) {
      queue.push(...n);
      continue;
    }
    if (typeof n !== "object" || n === null) continue;
    const node = n as Node;
    if (isType(node, /Product(Group)?$/i)) {
      const price = fromOffer(node.offers) ?? list(node.hasVariant).map((v) => fromOffer((v as Node | null)?.offers)).find(Boolean);
      if (price) return price;
    }
    queue.push(...list(node["@graph"]), ...list(node.mainEntity));
  }
  return null;
}

function attributes(tag: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) out[m[1].toLowerCase()] = decode(m[2] ?? m[3] ?? "");
  return out;
}

export function extractPrice(html: string): Price | null {
  for (const m of html.matchAll(/<script\b[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const price = fromJsonLd(JSON.parse(m[1].replace(/[\u0000-\u001f]+/g, " ")));
      if (price) return price;
    } catch {
      // Bozuk JSON-LD: sıradakine bak
    }
  }
  const meta: Record<string, string> = {};
  for (const m of html.matchAll(/<(?:meta|span|div|data|link)\b[^>]*\b(?:property|name|itemprop)\s*=[^>]*>/gi)) {
    const a = attributes(m[0]);
    const key = (a.property ?? a.name ?? a.itemprop ?? "").toLowerCase();
    if (key && a.content) meta[key] ??= a.content;
  }
  const price = ["product:sale_price:amount", "product:price:amount", "og:price:amount", "price"].map((k) => parseSchema(meta[k])).find(Boolean);
  if (!price) return null;
  return { price, currency: currencyOf(meta["product:price:currency"] ?? meta["og:price:currency"] ?? meta.pricecurrency) };
}
