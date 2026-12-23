// node --test src/lib/subscriptions.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { guessSite, nextRenewal, renewalsBetween, subscriptionTotals } from "./subscriptions.ts";
import type { Subscription } from "./types";

const sub = (over: Partial<Subscription>): Subscription => ({
  id: "a", name: "A", url: null, amount: 100, currency: "TRY", cycle: "monthly", renews_on: "2026-12-25", active: true, note: "", created_at: "", ...over,
});

test("sıradaki yenilenme", () => {
  assert.equal(nextRenewal("2026-12-23", "monthly", "2026-12-23"), "2026-12-23");
  assert.equal(nextRenewal("2027-03-01", "monthly", "2026-12-23"), "2027-03-01");
  assert.equal(nextRenewal("2026-12-22", "monthly", "2026-12-23"), "2027-01-22");
  assert.equal(nextRenewal("2026-12-22", "yearly", "2026-12-23"), "2027-12-22");
  assert.equal(nextRenewal("2020-12-22", "weekly", "2026-12-23"), "2026-12-29");
  assert.equal(nextRenewal("2015-01-05", "quarterly", "2026-12-23"), "2027-01-05");
});

test("ay sonu kaymaz", () => {
  assert.equal(nextRenewal("2026-01-31", "monthly", "2026-02-01"), "2026-02-28");
  assert.equal(nextRenewal("2026-01-31", "monthly", "2026-03-01"), "2026-03-31");
  assert.equal(nextRenewal("2024-02-29", "yearly", "2027-01-01"), "2027-02-28");
  assert.equal(nextRenewal("2024-02-29", "yearly", "2028-01-01"), "2028-02-29");
});

test("her gün için sonuç bugünden önce olmaz ve bir önceki ödeme geçmiştedir", () => {
  for (const cycle of ["weekly", "monthly", "quarterly", "semiannual", "yearly"] as const) {
    for (let i = 0; i < 800; i++) {
      const today = new Date(Date.UTC(2026, 0, 1 + i)).toISOString().slice(0, 10);
      const all = renewalsBetween("2025-08-31", cycle, "2025-08-31", "2030-01-01");
      assert.equal(nextRenewal("2025-08-31", cycle, today), all.find((d) => d >= today));
    }
  }
});

test("toplamlar: döviz çevrilir, duraklatılan ve kursuz olan katılmaz", () => {
  const subs = [
    sub({}),
    sub({ amount: 1200, cycle: "yearly", renews_on: "2027-06-01" }),
    sub({ amount: 10, currency: "USD", renews_on: "2026-12-23" }),
    sub({ amount: 5, currency: "EUR" }),
    sub({ amount: 999, active: false }),
  ];
  const t = subscriptionTotals(subs, { USD: 40 }, "2026-12-23");
  assert.deepEqual(t, { monthly: 600, yearly: 7200, next30: 500, missing: ["EUR"] });
});

test("site tahmini", () => {
  assert.equal(guessSite("NETFLIX Premium"), "https://netflix.com/");
  assert.equal(guessSite("YouTube Music"), "https://music.youtube.com/");
  assert.equal(guessSite("Claude Max"), "https://claude.ai/");
  assert.equal(guessSite("Spor salonu"), null);
});
