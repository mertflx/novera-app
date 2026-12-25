import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Giriş ve şifre kurtarma dışındaki sayfalar ile API'ler oturum gerektirir.
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  if (pathname === "/sifre-yenile/dogrula") return NextResponse.next();
  // Erişim anahtarıyla gelen uçlar kendi yetkilerini denetler; oturum yönlendirmesi uygulanmaz
  if (pathname.startsWith("/api/calendar/") || pathname === "/api/mcp" || pathname === "/api/oauth/kayit" || pathname === "/api/oauth/token") return NextResponse.next();
  // MCP istemcilerinin OAuth keşfi; tanımadığımız yoklamalar giriş sayfası yerine açıkça "yok" yanıtı alsın
  if (/^\/\.well-known\/oauth-(protected-resource|authorization-server)(\/|$)/.test(pathname)) return NextResponse.next();
  if (pathname.startsWith("/.well-known/")) return new NextResponse(null, { status: 404 });
  if (/^\/api\/(capture|feed)(\/|$)/.test(pathname) && request.headers.get("authorization")?.startsWith("Bearer nvr_")) return NextResponse.next();

  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (list) => {
          for (const { name, value } of list) request.cookies.set(name, value);
          response = NextResponse.next({ request });
          for (const { name, value, options } of list) response.cookies.set(name, value, options);
        },
      },
    },
  );

  // getClaims JWT imzasını doğrular (ve gerekirse oturumu yeniler); çerezdeki veriye körü körüne güvenilmez.
  const { data } = await supabase.auth.getClaims();
  const signedIn = Boolean(data?.claims?.sub);
  const isLogin = pathname === "/giris";

  if (!signedIn && !isLogin && pathname !== "/sifre-yenile") {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/giris";
    // Onay ekranı girişten sonra kaldığı yerden sürmeli
    url.search = pathname === "/baglan" ? `?${new URLSearchParams({ devam: pathname + request.nextUrl.search })}` : "";
    return NextResponse.redirect(url);
  }
  if (signedIn && isLogin) {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url);
  }
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|icons/|brand/|ocr/|sw\\.js|manifest\\.webmanifest|icon\\.png|favicon\\.ico).*)"],
};
