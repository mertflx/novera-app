import type { SupabaseClient } from "@supabase/supabase-js";
import { supabaseServer } from "@/lib/supabase/server";
import { bearer, tokenClient } from "@/lib/supabase/token";

// Bildirimdeki "Geri Al": kaydın oluşturduklarını siler, değiştirdiklerini eski hâline döndürür.

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const token = bearer(request);
  let db: SupabaseClient;
  if (request.headers.has("authorization")) {
    if (!token) return json({ error: "Erişim anahtarı geçersiz." }, 401);
    db = tokenClient();
  } else {
    db = await supabaseServer();
    const { data } = await db.auth.getUser();
    if (!data.user) return json({ error: "Oturum açman gerekiyor." }, 401);
  }

  const body = await request.json().catch(() => null);
  const key = typeof body?.key === "string" && UUID.test(body.key) ? body.key : null;
  if (!key) return json({ error: "Geçersiz kayıt anahtarı." }, 400);

  const { data, error } = await db.rpc("api_undo", { p_token: token, p_key: key });
  if (error) return error.code === "28000" ? json({ error: "Erişim anahtarı geçersiz." }, 401) : json({ error: "Geri alınamadı, tekrar dene." }, 500);
  return json({ ok: data === true });
}
