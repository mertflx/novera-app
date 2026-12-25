import { oauthError, oauthJson, oauthSecret, parseAuthRequest, redirectWith, sealCode } from "@/lib/oauth";
import { supabaseServer } from "@/lib/supabase/server";

/** /baglan ekranındaki "İzin ver". Oturum sahibi için MCP anahtarı üretir ve istemciye dönüş adresini verir. */
export async function POST(request: Request) {
  const secret = oauthSecret();
  if (!secret) return oauthError("not_found", 404);
  // Oturum çerezi tek başına yetmez: istek gerçekten bu sitenin sayfasından gelmeli
  if (request.headers.get("sec-fetch-site") !== "same-origin") return oauthError("forbidden", 403);
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const auth = body && parseAuthRequest(body);
  if (!auth) return oauthError("invalid_request");

  const { data, error } = await (await supabaseServer()).rpc("create_api_token", { p_kind: "mcp", p_label: `${auth.clientName} (OAuth)` });
  if (error) return error.message.includes("too many") ? oauthError("too_many_tokens", 409) : oauthError(error.code === "28000" ? "unauthorized" : "server_error", error.code === "28000" ? 401 : 500);
  return oauthJson({ redirect: redirectWith(auth, { code: sealCode(secret, data as string, auth) }) });
}
