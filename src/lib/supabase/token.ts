// Erişim anahtarıyla (Kestirmeler, widget, takvim, MCP) gelen istekler: çerez yok, yetkiyi api_* işlevleri denetler.
import { createClient } from "@supabase/supabase-js";

export const TOKEN_PATTERN = /^nvr_[0-9a-f]{48}$/;

export function tokenClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

/** `Authorization: Bearer nvr_…` → anahtar; yoksa ya da biçimi bozuksa null. */
export function bearer(request: Request): string | null {
  const token = /^Bearer\s+(\S+)$/i.exec(request.headers.get("authorization") ?? "")?.[1];
  return token && TOKEN_PATTERN.test(token) ? token : null;
}
