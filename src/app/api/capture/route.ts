import type { SupabaseClient } from "@supabase/supabase-js";
import { isDate, isTime } from "@/lib/capture/ai";
import { runCapture } from "@/lib/capture/engine";
import type { CaptureRequest, CaptureResult } from "@/lib/capture/types";
import { supabaseServer } from "@/lib/supabase/server";
import { bearer, tokenClient } from "@/lib/supabase/token";

// Tek kayıt ucu. Uygulama oturumla, Kestirmeler `Authorization: Bearer nvr_…` ile gelir.
// ?format=text → yalnızca bildirim metni (Kestirmeler yanıt gövdesini olduğu gibi gösterir).

const MAX_CHARS = 2000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_STORE = { "Cache-Control": "no-store" };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === "object" && v !== null && !Array.isArray(v);
const isUuid = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

function parseOverride(v: unknown): CaptureRequest["override"] | null {
  if (!isObj(v)) return null;
  const { project_id, priority, date, time, description, type } = v;
  if (project_id !== undefined && project_id !== null && !isUuid(project_id)) return null;
  if (priority !== undefined && priority !== 0 && priority !== 1 && priority !== 2) return null;
  if (date !== undefined && date !== "" && !isDate(date)) return null;
  if (time !== undefined && time !== "" && !isTime(time)) return null;
  if (description !== undefined && (typeof description !== "string" || description.length > 5000)) return null;
  if (type !== undefined && type !== "task" && type !== "event" && type !== "note") return null;
  return { project_id, priority, date: date || undefined, time: time || undefined, description, type } as CaptureRequest["override"];
}

/** Geçerliyse istek, değilse hata metni */
function parseRequest(body: unknown): CaptureRequest | string {
  if (!isObj(body) || typeof body.text !== "string") return "Geçersiz istek.";
  const text = body.text.trim();
  if (!text) return "Kaydedilecek bir metin yok.";
  if (text.length > MAX_CHARS) return `Metin çok uzun (en fazla ${MAX_CHARS} karakter).`;
  const { key, at, target, source, override } = body;
  if (key !== undefined && !isUuid(key)) return "Geçersiz kayıt anahtarı.";
  if (target !== undefined && !isUuid(target)) return "Geçersiz seçim.";
  if (at !== undefined && (typeof at !== "string" || at.length > 40)) return "Geçersiz zaman.";
  const req: CaptureRequest = { text, key, at, target, source: source as CaptureRequest["source"] };
  if (override !== undefined && override !== null) {
    const parsed = parseOverride(override);
    if (!parsed) return "Geçersiz ayrıntı seçimi.";
    req.override = parsed;
  }
  return req;
}

async function readBody(request: Request, allowText: boolean): Promise<unknown> {
  const type = (request.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
  try {
    if (type === "application/json") return await request.json();
    if (!allowText) return null;
    if (type === "text/plain") return { text: await request.text() };
    if (type === "application/x-www-form-urlencoded" || type === "multipart/form-data") return { text: (await request.formData()).get("text") };
  } catch {
    return null;
  }
  return null;
}

export async function POST(request: Request) {
  const asText = new URL(request.url).searchParams.get("format") === "text";
  const plain = (body: string, status = 200) => new Response(body, { status, headers: { ...NO_STORE, "Content-Type": "text/plain; charset=utf-8" } });
  const fail = (error: string, status: number) => (asText ? plain(error, status) : Response.json({ error }, { status, headers: NO_STORE }));

  // Authorization başlığı varsa yalnızca anahtar geçerlidir, oturuma düşülmez
  const usesToken = request.headers.has("authorization");
  const token = bearer(request);
  let db: SupabaseClient;
  if (usesToken) {
    if (!token) return fail("Erişim anahtarı geçersiz.", 401);
    db = tokenClient();
  } else {
    db = await supabaseServer();
    const { data } = await db.auth.getUser();
    if (!data.user) return fail("Oturum açman gerekiyor.", 401);
  }

  const req = parseRequest(await readBody(request, usesToken));
  if (typeof req === "string") return fail(req, 400);
  req.source = usesToken ? (req.source === "voice" ? "voice" : "shortcut") : req.source === "voice" ? "voice" : "app";

  let result: CaptureResult;
  try {
    result = await runCapture(db, token, req);
  } catch (e) {
    const code = (e as { code?: string } | null)?.code;
    if (code === "28000") return fail("Erişim anahtarı geçersiz.", 401);
    if (code === "P0002") return fail("Kayıt bulunamadı.", 404);
    return fail("Kaydedilemedi, tekrar dene.", 500);
  }
  if (!asText) return Response.json(result, { headers: NO_STORE });
  if (result.status === "ambiguous") return plain(`Birden fazla eşleşme: ${(result.choices ?? []).map((c) => c.title).join(" · ")}. Daha açık söyle.`);
  return plain(result.message);
}
