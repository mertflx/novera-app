"use client";

import { useEffect, useState } from "react";
import { rateSymbol, type Rates } from "./subscriptions";
import type { Quote } from "./types";

/** Verilen dövizlerin TL kurunu çeker; sekme görünürken 30 dakikada bir yeniler. TRY dışında döviz yoksa istek atmaz. */
export function useRates(currencies: string[]) {
  const key = [...new Set(currencies)].filter((c) => c !== "TRY").sort().join(",");
  const [state, setState] = useState<{ key: string; rates: Rates; failed: boolean }>({ key: "", rates: {}, failed: false });

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(key.split(",").map(rateSymbol).join(","))}`);
        if (!res.ok) throw new Error();
        const { quotes } = (await res.json()) as { quotes: Quote[] };
        const rates: Rates = {};
        for (const currency of key.split(",")) {
          const quote = quotes.find((q) => q.symbol === rateSymbol(currency));
          if (quote) rates[currency] = quote.price;
        }
        // Bu turda alınamayan kur için eskisi korunur
        if (!cancelled) setState((s) => ({ key, rates: { ...s.rates, ...rates }, failed: false }));
      } catch {
        if (!cancelled) setState((s) => ({ ...s, key, failed: true }));
      }
    };
    void load();
    const id = setInterval(load, 30 * 60_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [key]);

  return { rates: state.rates, loading: Boolean(key) && state.key !== key, failed: state.failed };
}
