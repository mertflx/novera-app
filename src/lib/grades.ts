/**
 * Yaygın bir üniversite not sistemi:
 * - Yarıyıl içi çalışmaların (vize vb.) ham başarı notuna etkisi %40,
 * - Final veya bütünleme sınavının etkisi %60.
 * - Finalden belirlenen barajın altında alan doğrudan kalır.
 * Üniversiten farklı oranlar kullanıyorsa aşağıdaki iki değeri değiştir. Burada yalnızca ham not hesaplanır.
 */
export const FINAL_WEIGHT = 0.6;
export const MIDTERM_WEIGHT = 0.4;

export type FinalNeed =
  | { kind: "ok"; final: number; byTarget: number; byLimit: boolean }
  | { kind: "impossible"; best: number };

/** Hedef ham nota ulaşmak için finalde alınması gereken en düşük tam sayı not. */
export function requiredFinal(midterm: number, target: number, finalMin: number): FinalNeed {
  const exact = (target - midterm * MIDTERM_WEIGHT) / FINAL_WEIGHT;
  // Kayan nokta artıklarını (örn. 49.0000000001) yukarı yuvarlamamak için önce kırp
  const byTarget = Math.max(0, Math.ceil(Math.round(exact * 1e6) / 1e6));
  const final = Math.max(byTarget, finalMin);
  if (final > 100) return { kind: "impossible", best: rawScore(midterm, 100) };
  return { kind: "ok", final, byTarget, byLimit: finalMin > byTarget };
}

export const rawScore = (midterm: number, final: number) => Math.round((midterm * MIDTERM_WEIGHT + final * FINAL_WEIGHT) * 100) / 100;

/** "72,5" ya da "72.5" → 72.5; 0–100 dışı veya geçersizse null */
export function parseScore(v: string): number | null {
  const t = v.trim().replace(",", ".");
  if (!t || !/^\d{1,3}(\.\d{1,2})?$/.test(t)) return null;
  const n = Number(t);
  return n >= 0 && n <= 100 ? n : null;
}
