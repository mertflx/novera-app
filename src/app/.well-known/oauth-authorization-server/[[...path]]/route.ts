import { oauthError, oauthJson, oauthSecret, publicOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** RFC 8414: yetki sunucusunun uçları. */
export function GET(request: Request) {
  if (!oauthSecret()) return oauthError("not_found", 404);
  const origin = publicOrigin(request);
  return oauthJson({
    issuer: origin,
    authorization_endpoint: `${origin}/baglan`,
    token_endpoint: `${origin}/api/oauth/token`,
    registration_endpoint: `${origin}/api/oauth/kayit`,
    response_types_supported: ["code"],
    grant_types_supported: ["authorization_code"],
    code_challenge_methods_supported: ["S256"],
    token_endpoint_auth_methods_supported: ["none"],
  });
}
