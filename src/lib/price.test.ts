// node --test src/lib/price.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { extractPrice, parseAmount } from "./price.ts";
import { displayUrl, normalizeUrl } from "./url.ts";

test("tutar biçimleri", () => {
  const cases: [unknown, number | null][] = [
    ["1.249,90 TL", 1249.9], ["1,249.90", 1249.9], ["₺1.250", 1250], ["1249.9", 1249.9], ["1.234.567", 1234567],
    ["99,5", 99.5], [499, 499], ["", null], ["0", null], ["yok", null], [null, null],
  ];
  for (const [raw, want] of cases) assert.equal(parseAmount(raw), want, String(raw));
});

test("JSON-LD ürün fiyatı, @graph ve AggregateOffer", () => {
  const ld = (o: unknown) => `<script type="application/ld+json">${JSON.stringify(o)}</script>`;
  assert.deepEqual(extractPrice(ld({ "@type": "Product", offers: { price: "1249.90", priceCurrency: "TRY" } })), { price: 1249.9, currency: "TRY" });
  assert.deepEqual(extractPrice(ld({ "@graph": [{ "@type": "WebPage" }, { "@type": ["Product"], offers: [{ lowPrice: 20, priceCurrency: "USD" }] }] })), { price: 20, currency: "USD" });
  assert.deepEqual(extractPrice(ld({ "@type": "ProductGroup", hasVariant: [{ offers: { price: 75 } }] })), { price: 75, currency: "TRY" });
  // Benzer ürün listesi ana ürün sayılmaz
  assert.equal(extractPrice(ld({ "@type": "ItemList", itemListElement: [{ "@type": "Product", offers: { price: 5 } }] })), null);
});

test("meta etiketleri ve bozuk JSON-LD", () => {
  const html = `<script type="application/ld+json">{bozuk</script><meta content="1250.000" property="product:price:amount"/><meta property="product:price:currency" content="TL">`;
  assert.deepEqual(extractPrice(html), { price: 1250, currency: "TRY" });
  assert.equal(extractPrice("<html><p>1.000 TL</p></html>"), null);
});

test("adres düzeltme", () => {
  assert.equal(normalizeUrl(" site.vercel.app/edit "), "https://site.vercel.app/edit");
  assert.equal(normalizeUrl("localhost:3000"), "https://localhost:3000/");
  for (const bad of ["", "javascript:alert(1)", "data:text/html,x", "merhaba", "a b.com", "https://u:p@site.com"]) assert.equal(normalizeUrl(bad), null, bad);
  assert.equal(displayUrl("https://www.site.com/edit/?a=1#b"), "site.com/edit");
});
