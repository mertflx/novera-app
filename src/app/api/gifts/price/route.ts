import { fetchPrice } from "@/lib/price-server";
import { supabaseServer } from "@/lib/supabase/server";

// Hediye fikrinin linkinden güncel fiyatı okur ve kayda yazar. Adres istekten değil kayıttan alınır.

export const maxDuration = 20;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const answer = (body: object, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const db = await supabaseServer();
  const { data: auth } = await db.auth.getUser();
  if (!auth.user) return answer({ error: "unauthorized" }, 401);

  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  if (typeof body?.id !== "string" || !UUID.test(body.id)) return answer({ error: "Geçersiz istek." }, 400);

  const { data: gift, error } = await db.from("gift_ideas").select("url").eq("id", body.id).maybeSingle();
  if (error) return answer({ error: "Kayıt okunamadı." }, 500);
  if (!gift) return answer({ error: "Kayıt bulunamadı." }, 404);

  const found = gift.url ? await fetchPrice(gift.url) : null;
  if (!found) return answer({ price: null });

  const checkedAt = new Date().toISOString();
  // Bu sırada link değiştiyse eski ürünün fiyatı yazılmasın
  const { error: failed } = await db
    .from("gift_ideas")
    .update({ price: found.price, currency: found.currency, price_checked_at: checkedAt })
    .eq("id", body.id)
    .eq("url", gift.url);
  if (failed) return answer({ error: "Fiyat kaydedilemedi." }, 500);
  return answer({ ...found, checkedAt });
}
