import { NextResponse, type NextRequest } from "next/server";
import { supabaseServer } from "@/lib/supabase/server";
import { fetchQuotes } from "@/lib/quotes-server";

// Hisse fiyatları (Yahoo Finance, ~15 dk gecikmeli olabilir). Sunucudan çekilir ki tarayıcı
// üçüncü taraflara doğrudan bağlanmasın. Yalnızca giriş yapmış kullanıcıya yanıt verir.

const SYMBOL = /^[A-Z0-9.\-=^]{1,15}$/;

export async function GET(request: NextRequest) {
  const supabase = await supabaseServer();
  const { data } = await supabase.auth.getUser();
  if (!data.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const symbols = [...new Set((request.nextUrl.searchParams.get("symbols") ?? "").toUpperCase().split(","))]
    .filter((s) => SYMBOL.test(s))
    .slice(0, 30);
  const quotes = await fetchQuotes(symbols);

  return NextResponse.json({ quotes }, { headers: { "Cache-Control": "private, max-age=60" } });
}
