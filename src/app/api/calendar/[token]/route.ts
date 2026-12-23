import { buildIcs, type IcsSource } from "@/lib/ics";
import { TOKEN_PATTERN, tokenClient } from "@/lib/supabase/token";

// Takvim aboneliği: /api/calendar/nvr_….ics (Google ve Apple Takvim başlık gönderemediği için anahtar adreste).

const fail = (error: string, status: number) => Response.json({ error }, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const token = (await params).token.replace(/\.ics$/, "");
  if (!TOKEN_PATTERN.test(token)) return fail("Erişim anahtarı geçersiz.", 401);

  const { data, error } = await tokenClient().rpc("api_feed", { p_token: token });
  if (error) return error.code === "28000" ? fail("Erişim anahtarı geçersiz.", 401) : fail("Takvim alınamadı.", 500);

  const feed = data as IcsSource;
  return new Response(buildIcs({ ...feed, timezone: feed.timezone || "Europe/Istanbul" }, new Date()), {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="novera.ics"',
      "Cache-Control": "no-store",
    },
  });
}
