// Ürün sayfasını sunucudan çeker (ağ güvenliği safe-fetch.ts içinde).
import { extractPrice, type Price } from "./price";
import { fetchPublic } from "./safe-fetch";

const MAX_BYTES = 4_000_000;
const TIMEOUT_MS = 9000;

const isPage = (status: number, type: string) => status === 200 && /html/i.test(type);

/** Site engellerse, sayfada fiyat yoksa ya da adres uygun değilse null. */
export async function fetchPrice(address: string): Promise<Price | null> {
  try {
    const page = await fetchPublic(address, {
      accept: "text/html,application/xhtml+xml",
      signal: AbortSignal.timeout(TIMEOUT_MS),
      maxBytes: MAX_BYTES,
      wanted: isPage,
    });
    return isPage(page.status, page.type) ? extractPrice(page.body.toString("utf8")) : null;
  } catch {
    // Zaman aşımı, bağlantı ya da adres hatası
    return null;
  }
}
