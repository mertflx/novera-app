import { isCurrent, parseTarget } from "@/lib/notification-target";
import { supabaseServer } from "@/lib/supabase/server";

// Bildirimdeki "Tamamlandı" düğmesi (public/sw.js). Oturum çerezini kullanır; erişimi RLS sınırlar.

const json = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  // JSON başlığı şartı: başka siteden form gönderilerek tetiklenemez
  if (!request.headers.get("content-type")?.startsWith("application/json")) return json({ error: "Geçersiz istek." }, 415);
  const target = parseTarget(((await request.json().catch(() => null)) as { target?: unknown } | null)?.target);
  if (!target) return json({ error: "Geçersiz istek." }, 400);

  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return json({ error: "unauthorized" }, 401);

  const now = new Date().toISOString();
  if (target.kind === "task") {
    // Zaten bitmiş görev yeniden yazılmaz: tamamlanma anı korunur
    const { error } = await db.from("tasks").update({ status: "done", completed_at: now }).eq("id", target.id).neq("status", "done");
    return error ? json({ error: "Kaydedilemedi." }, 500) : json({ ok: true });
  }

  const { data: event, error } = await db.from("events").select("starts_at").eq("id", target.id).maybeSingle();
  if (error) return json({ error: "Kayıt okunamadı." }, 500);
  // Silinmiş ya da ileri taşınmış etkinlikte yapılacak bir şey kalmamıştır
  if (!event || !isCurrent(target, event.starts_at)) return json({ ok: true });
  const { error: failed } = await db.from("events").update({ completed_at: now }).eq("id", target.id).eq("starts_at", event.starts_at).is("completed_at", null);
  return failed ? json({ error: "Kaydedilemedi." }, 500) : json({ ok: true });
}
