// Groq (OpenAI uyumlu) sohbet çağrısı. SDK yok, düz fetch. Yalnızca sunucuda (route handler) içe aktar:
// anahtar istemciye sızmasın.

export const GROQ_TEXT_MODEL = process.env.GROQ_TEXT_MODEL || "openai/gpt-oss-120b";
export const GROQ_VISION_MODEL = process.env.GROQ_VISION_MODEL || "qwen/qwen3.8-27b";

export type GroqErrorKind = "no_key" | "rate_limit" | "failed";

export class GroqError extends Error {
  constructor(
    public kind: GroqErrorKind,
    message: string,
  ) {
    super(message);
    this.name = "GroqError";
  }
}

export type GroqContentPart = { type: "text"; text: string } | { type: "image_url"; image_url: { url: string } };
export type GroqMessage = { role: "system" | "user" | "assistant"; content: string | GroqContentPart[] };

export async function groqChat({
  model,
  messages,
  temperature = 0.2,
  maxTokens = 2048,
  json = false,
}: {
  model: string;
  messages: GroqMessage[];
  temperature?: number;
  maxTokens?: number;
  json?: boolean;
}): Promise<string> {
  const key = process.env.GROQ_API_KEY;
  if (!key) throw new GroqError("no_key", "GROQ_API_KEY tanımlı değil");

  const body: Record<string, unknown> = { model, messages, temperature, max_tokens: maxTokens };
  if (json) body.response_format = { type: "json_object" };
  // gpt-oss modelleri düşünme çabasını destekler; düşük tutmak hızlı ve ucuz
  if (model.startsWith("openai/gpt-oss")) body.reasoning_effort = "low";

  let res: Response;
  try {
    res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
  } catch {
    throw new GroqError("failed", "Groq'a ulaşılamadı");
  }
  if (res.status === 429) throw new GroqError("rate_limit", "Groq istek sınırı");
  if (!res.ok) throw new GroqError("failed", `Groq hata ${res.status}`);

  const content = (await res.json().catch(() => null))?.choices?.[0]?.message?.content;
  if (typeof content !== "string") throw new GroqError("failed", "Groq boş yanıt");
  return content;
}

/** Route'lar için ortak hata → HTTP yanıtı eşlemesi. */
export function groqErrorResponse(e: unknown): { error: string; status: number } {
  if (e instanceof GroqError) {
    if (e.kind === "no_key") return { error: "Yapay zekâ henüz ayarlanmamış (GROQ_API_KEY eksik).", status: 503 };
    if (e.kind === "rate_limit") return { error: "Yapay zekâ şu an yoğun, biraz sonra tekrar dene.", status: 429 };
    return { error: "Yapay zekâ yanıt veremedi, tekrar dene.", status: 502 };
  }
  return { error: "Beklenmeyen bir hata oluştu.", status: 500 };
}
