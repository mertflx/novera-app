import { CLIENT_ID, oauthError, oauthJson, oauthSecret, redirectClient } from "@/lib/oauth";

/** RFC 7591 istemci kaydı. Saklanan bir şey yok: herkes aynı kimliği alır, güvenlik dönüş adresi listesi ile PKCE'dedir. */
export async function POST(request: Request) {
  if (!oauthSecret()) return oauthError("not_found", 404);
  const body = (await request.json().catch(() => null)) as { redirect_uris?: unknown } | null;
  const uris = body?.redirect_uris;
  if (!Array.isArray(uris) || !uris.length || uris.length > 10 || !uris.every((u) => redirectClient(u))) return oauthError("invalid_redirect_uri");
  return oauthJson({ client_id: CLIENT_ID, redirect_uris: uris, token_endpoint_auth_method: "none", grant_types: ["authorization_code"], response_types: ["code"] }, 201);
}
