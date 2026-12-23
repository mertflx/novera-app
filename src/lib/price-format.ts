// Fiyat yazımı ve okunması (hediye fikirleri ve abonelikler ortak kullanır).

export function formatPrice(price: number, currency: string) {
  const digits = Number.isInteger(price) ? 0 : 2;
  const options = { minimumFractionDigits: digits, maximumFractionDigits: digits };
  try {
    return new Intl.NumberFormat("tr-TR", { style: "currency", currency, ...options }).format(price);
  } catch {
    return `${new Intl.NumberFormat("tr-TR", options).format(price)} ${currency ?? ""}`.trim();
  }
}

/** "1.250,50", "1.250" ve "1250.50" biçimlerini kabul eder; geçersizse null. */
export function parsePrice(input: string): number | null {
  let s = input.replace(/\s|₺|TL/gi, "");
  if (s.includes(",")) s = s.replace(/\./g, "").replace(",", ".");
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, "");
  const n = /^\d{1,10}(\.\d{1,2})?$/.test(s) ? Number(s) : 0;
  return n > 0 ? n : null;
}
