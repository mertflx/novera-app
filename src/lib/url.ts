/** Elle yazılan adresi düzeltir ("site.vercel.app" → "https://site.vercel.app/"). Web adresi değilse null. */
export function normalizeUrl(input: string): string | null {
  const s = input.trim();
  if (!s || /\s/.test(s)) return null;
  const full = /^https?:\/\//i.test(s) ? s : /^[a-z][a-z\d+.-]*:(?!\d)/i.test(s) ? null : `https://${s}`;
  if (!full || !URL.canParse(full)) return null;
  const url = new URL(full);
  if (url.username || url.password) return null;
  if (!url.hostname.includes(".") && url.hostname !== "localhost") return null;
  return url.href.length <= 2000 ? url.href : null;
}

/** Kısa gösterim: "site.vercel.app/edit" */
export function displayUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/i, "").replace(/[?#].*$/, "").replace(/\/$/, "");
}

/** Adres değişince önbellekteki görsel yenilensin diye kısa özet (FNV-1a) */
export function shortHash(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return (h >>> 0).toString(36);
}
