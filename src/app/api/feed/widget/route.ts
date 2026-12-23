import { WIDGET_MODULE } from "@/lib/widget-script";

// Scriptable widget'ının kodu; kişisel veri içermez. Yapıştırılan yükleyici her çalışmada buradan günceli alır.
export function GET() {
  return new Response(WIDGET_MODULE, { headers: { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" } });
}
