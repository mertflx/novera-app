// Gemini generateContent çağrısı (yapılandırılmış JSON). SDK yok, düz fetch. Yalnızca sunucuda içe aktar.
// Ücretsiz katman: hata, kota ya da anahtar yoksa null döner; başka (ücretli) model ya da sağlayıcı denenmez.
// Metin ve anahtar hiçbir zaman günlüğe yazılmaz.

const DEFAULT_MODEL = "gemini-3.5-flash-lite";
const TIMEOUT_MS = 5000;
const COOLDOWN_MS = 10 * 60_000;

/** 429 sonrası bu ana kadar çağrı yapılmaz (sunucu örneği başına). */
let coolUntil = 0;

export async function geminiJson({ system, user, schema, maxOutputTokens = 2048 }: {
  system: string;
  user: string;
  schema: unknown;
  maxOutputTokens?: number;
}): Promise<unknown | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key || Date.now() < coolUntil) return null;
  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  try {
    const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: [{ text: user }] }],
        generationConfig: { temperature: 0, responseMimeType: "application/json", responseJsonSchema: schema, maxOutputTokens },
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.status === 429) coolUntil = Date.now() + COOLDOWN_MS;
    if (!res.ok) return null;
    const data = await res.json();
    const parts: { text?: unknown; thought?: boolean }[] = data?.candidates?.[0]?.content?.parts ?? [];
    const text = parts.map((p) => (!p.thought && typeof p.text === "string" ? p.text : "")).join("");
    return text ? JSON.parse(text) : null;
  } catch {
    return null;
  }
}
