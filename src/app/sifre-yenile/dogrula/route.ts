import { NextRequest, NextResponse } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  const flowId = request.nextUrl.searchParams.get("sb_flow_id") ?? undefined;
  let destination = "/sifre-yenile?gecersiz=1";

  if (code) {
    const supabase = await supabaseServer();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code, { flowId });
    if (!error && data.session) {
      destination = "/sifre-yenile";
    }
  }

  return new NextResponse(null, {
    status: 303,
    headers: { Location: destination, "Cache-Control": "no-store" },
  });
}
