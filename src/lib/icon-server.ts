// Bir sitenin ikonunu sunucudan çeker: CSP yalnızca kendi kaynağımızdan görsele izin veriyor.
import { iconCandidates, imageType, manifestHref, manifestIcons } from "./icon";
import { fetchPublic } from "./safe-fetch";

const TIMEOUT_MS = 9000;
/** Tek bir yavaş aday bütün süreyi tüketmesin */
const STEP_MS = 3500;
const PAGE_BYTES = 2_000_000;
const MANIFEST_BYTES = 500_000;
const ICON_BYTES = 1_000_000;

export type Icon = { type: string; body: Buffer };

const onVercel = (host: string) => host === "vercel.com" || host.endsWith(".vercel.com");

/** Tür uzak sunucunun başlığından değil, içerikten belirlenir */
function asIcon(body: Buffer): Icon | null {
  const type = body.length <= ICON_BYTES ? imageType(body) : null;
  return type ? { type, body } : null;
}

function fromData(url: string): Icon | null {
  const comma = url.indexOf(",");
  if (comma < 0) return null;
  // Geçersiz % dizileri (ör. SVG içinde "100%") olduğu gibi kalır
  const text = url.slice(comma + 1).replace(/(?:%[\da-f]{2})+/gi, (run) => {
    try {
      return decodeURIComponent(run);
    } catch {
      return run;
    }
  });
  return asIcon(Buffer.from(text, /;base64$/i.test(url.slice(0, comma)) ? "base64" : "utf8"));
}

async function load(url: string, signal: AbortSignal): Promise<Icon | null> {
  if (url.startsWith("data:")) return fromData(url);
  try {
    const res = await fetchPublic(url, {
      accept: "image/avif,image/webp,image/svg+xml,image/*,*/*;q=0.8",
      signal: AbortSignal.any([signal, AbortSignal.timeout(STEP_MS)]),
      // Sınırdaki dosya kesilmiş sayılmasın
      maxBytes: ICON_BYTES + 1,
      wanted: (status) => status === 200,
    });
    return res.status === 200 && !res.truncated ? asIcon(res.body) : null;
  } catch {
    return null;
  }
}

async function fromManifest(url: string, signal: AbortSignal): Promise<string[]> {
  try {
    const res = await fetchPublic(url, {
      accept: "application/manifest+json,application/json",
      signal: AbortSignal.any([signal, AbortSignal.timeout(STEP_MS)]),
      maxBytes: MANIFEST_BYTES,
      wanted: (status) => status === 200,
    });
    if (res.status !== 200 || res.truncated) return [];
    return manifestIcons(JSON.parse(res.body.toString("utf8").replace(/^\uFEFF/, "")), res.url.href);
  } catch {
    return [];
  }
}

/** Sayfaya ulaşılamazsa ya da ikon yoksa null. */
export async function fetchIcon(address: string): Promise<Icon | null> {
  const signal = AbortSignal.timeout(TIMEOUT_MS);
  try {
    // Durum kodu ne olursa olsun HTML'e bakılır: hata sayfaları da ikon belirtebilir
    const page = await fetchPublic(address, {
      accept: "text/html,application/xhtml+xml",
      signal,
      maxBytes: PAGE_BYTES,
      wanted: (_, type) => /html/i.test(type),
    });
    // Korumalı dağıtım Vercel girişine yönlenir; Vercel'in logosu gösterilmesin
    if (onVercel(page.url.hostname) && !onVercel(new URL(address).hostname)) return null;

    const html = page.body.toString("utf8");
    for (const url of iconCandidates(html, page.url.href).slice(0, 4)) {
      const icon = await load(url, signal);
      if (icon) return icon;
    }
    const manifest = manifestHref(html, page.url.href);
    if (manifest) {
      for (const url of (await fromManifest(manifest, signal)).slice(0, 2)) {
        const icon = await load(url, signal);
        if (icon) return icon;
      }
    }
    return await load(new URL("/favicon.ico", page.url).href, signal);
  } catch {
    // Zaman aşımı, bağlantı ya da adres hatası
    return null;
  }
}

/** Bilinen marka logosu: site sunucu isteklerini engelliyorsa Google'ın ikon arşivine bakılır (yalnızca alan adı gider). */
export async function fetchBrandIcon(address: string): Promise<Icon | null> {
  const own = await fetchIcon(address);
  if (own) return own;
  const domain = encodeURIComponent(new URL(address).hostname);
  // Bilinmeyen sitede 404 döner; load bunu ikon saymaz
  return load(`https://www.google.com/s2/favicons?domain=${domain}&sz=128`, AbortSignal.timeout(STEP_MS));
}
