import { fetchBrandIcon, fetchIcon } from "@/lib/icon-server";
import { supabaseServer } from "@/lib/supabase/server";
import { shortHash } from "@/lib/url";

// Proje linkinin ya da aboneliğin (t=subscriptions) sitesindeki ikonu getirir. Adres istekten değil kayıttan alınır.

export const maxDuration = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const answer = (body: object, status: number, cache = "no-store") => Response.json(body, { status, headers: { "Cache-Control": cache } });

export async function GET(request: Request) {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return answer({ error: "unauthorized" }, 401);

  const params = new URL(request.url).searchParams;
  const id = params.get("id");
  const t = params.get("t");
  if (!id || !UUID.test(id) || (t !== null && t !== "subscriptions")) return answer({ error: "Geçersiz istek." }, 400);

  const { data: link, error } = await db.from(t ?? "project_links").select("url").eq("id", id).maybeSingle();
  if (error) return answer({ error: "Kayıt okunamadı." }, 500);
  if (!link?.url) return answer({ error: "Kayıt bulunamadı." }, 404);

  // Düzenleme henüz kaydedilmediyse eski adresin ikonu yeni sürüm adına önbelleğe girmesin
  if (params.has("v") && params.get("v") !== shortHash(link.url)) return answer({ error: "Kayıt güncel değil." }, 409);

  const icon = await (t ? fetchBrandIcon : fetchIcon)(link.url);
  if (!icon) return answer({ error: "İkon bulunamadı." }, 404, "private, max-age=3600");

  return new Response(new Uint8Array(icon.body), {
    headers: {
      "Content-Type": icon.type,
      "Cache-Control": "private, max-age=604800",
      "X-Content-Type-Options": "nosniff",
      // <img> bunu yok sayar; dışarıdan gelen SVG'nin kendi kaynağımızda belge olarak açılmasını engeller
      "Content-Disposition": "attachment",
    },
  });
}
