import { CLIENT_ID, oauthError, oauthJson, oauthSecret, openCode } from "@/lib/oauth";

/** Yetki kodunu MCP anahtarıyla değiştirir. Anahtar, Ayarlar'dan iptal edilene kadar geçerlidir. */
export async function POST(request: Request) {
  const secret = oauthSecret();
  if (!secret) return oauthError("not_found", 404);
  const form = await request.formData().catch(() => null);
  if (!form) return oauthError("invalid_request");
  if (form.get("grant_type") !== "authorization_code") return oauthError("unsupported_grant_type");
  if (form.get("client_id") !== CLIENT_ID) return oauthError("invalid_client", 401);
  const token = openCode(secret, { code: form.get("code"), verifier: form.get("code_verifier"), redirectUri: form.get("redirect_uri") });
  return token ? oauthJson({ access_token: token, token_type: "Bearer" }) : oauthError("invalid_grant");
}
