"use client";

import { useEffect, useState } from "react";
import { isFund } from "./holding-import";
import type { Holding, Quote } from "./types";

/** Portföydeki semboller için fiyatları çeker; sekme görünürken 2 dakikada bir yeniler. */
export function useQuotes(holdings: Holding[]) {
  const key = [...new Set(holdings.filter((h) => !isFund(h.symbol)).map((h) => h.symbol))].sort().join(",");
  const [state, setState] = useState<{ key: string; quotes: Record<string, Quote>; failed: boolean }>({ key: "", quotes: {}, failed: false });

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    const load = async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const res = await fetch(`/api/quotes?symbols=${encodeURIComponent(key)}`);
        if (!res.ok) throw new Error();
        const { quotes } = (await res.json()) as { quotes: Quote[] };
        if (!cancelled) setState({ key, quotes: Object.fromEntries(quotes.map((q) => [q.symbol, q])), failed: false });
      } catch {
        if (!cancelled) setState((s) => ({ ...s, key, failed: true }));
      }
    };
    void load();
    const id = setInterval(load, 120_000);
    document.addEventListener("visibilitychange", load);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", load);
    };
  }, [key]);

  return { quotes: state.quotes, loading: Boolean(key) && state.key !== key, failed: state.failed };
}

export { portfolioTotals, type PortfolioTotal } from "./portfolio-totals";

export function money(value: number, currency: string) {
  try {
    return new Intl.NumberFormat("tr-TR", { style: "currency", currency: currency || "TRY", maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${value.toLocaleString("tr-TR", { maximumFractionDigits: 2 })} ${currency}`;
  }
}

export const percent = (ratio: number) =>
  `${ratio >= 0 ? "+" : "−"}${Math.abs(ratio * 100).toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`;
