import type { SupabaseClient } from "@supabase/supabase-js";
import { schoolProject } from "@/lib/agenda";
import { buildFeed, type FeedData } from "@/lib/capture/engine";
import { projectSymbol } from "@/lib/project-symbol";
import { supabaseServer } from "@/lib/supabase/server";
import { bearer, tokenClient } from "@/lib/supabase/token";

/*
 * iOS widget'ı (Scriptable) ve televizyon için 14 günlük özet.
 * {
 *   updatedAt: ISO, timezone,
 *   next: Item | null,          // süren ya da sıradaki saatli kayıt (görevler sayılmaz)
 *   today: Item[],              // bugünün etkinlik, ders, sınav ve doğum günleri
 *   upcoming: Item[],           // yarından itibaren, en fazla 15
 *   tasks: { today: T[], overdue: T[], later: T[], undated: T[] }   // her biri en fazla 30
 * }
 * Item = { kind, title, when, start, end, allDay, location, project: { id, name, color } | null }
 * T    = { id, title, when, due, priority, location, project }
 *
 * ?widget=1 eklenince: theme (sitede seçilen tema ya da null), widgetTheme ve open (Ayarlar'daki widget seçimleri),
 * logos ({ proje id: data URL }), symbols ({ logosuz proje id: kategori simgesi }),
 * school (ders ve sınavların proje id'si). upcoming'de 15'ten sonra gelen ders dışı kayıtlar da bulunur.
 */

type WidgetInfo = { theme: string | null; widget_theme?: string; widget_open?: string; projects: { id: string; name: string; logo: string | null }[] };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET(request: Request) {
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

  const widget = new URL(request.url).searchParams.has("widget");
  const [{ data, error }, extra] = await Promise.all([
    db.rpc("api_feed", { p_token: token }),
    widget ? db.rpc("api_widget", { p_token: token }) : null,
  ]);
  if (error) return error.code === "28000" ? json({ error: "Erişim anahtarı geçersiz." }, 401) : json({ error: "Ajanda alınamadı." }, 500);

  const { updatedAt, timezone, next, today, upcoming, tasks } = buildFeed(data as FeedData, new Date());
  // Logo ve tema alınamazsa widget yine çalışır: simge gösterir, telefonun görünümünü izler
  const info = extra?.data as WidgetInfo | null | undefined;
  return json({
    updatedAt, timezone, next, today,
    upcoming: widget ? upcoming.filter((i, n) => n < 15 || i.kind !== "lesson").slice(0, 30) : upcoming.slice(0, 15),
    tasks: { today: tasks.today.slice(0, 30), overdue: tasks.overdue.slice(0, 30), later: tasks.later.slice(0, 30), undated: tasks.undated.slice(0, 30) },
    ...(widget && {
      theme: info?.theme ?? null,
      widgetTheme: info?.widget_theme ?? null,
      open: info?.widget_open ?? null,
      logos: Object.fromEntries((info?.projects ?? []).filter((p) => p.logo).map((p) => [p.id, p.logo])),
      symbols: Object.fromEntries((info?.projects ?? []).filter((p) => !p.logo).map((p) => [p.id, projectSymbol(p.name)])),
      school: schoolProject(info?.projects ?? [])?.id ?? null,
    }),
  });
}
