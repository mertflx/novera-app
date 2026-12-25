import { oauthError, oauthJson, oauthSecret, publicOrigin } from "@/lib/oauth";

export const dynamic = "force-dynamic";

/** RFC 9728: MCP istemcisi hangi yetki sunucusuna gideceğini buradan öğrenir. */
export function GET(request: Request) {
  if (!oauthSecret()) return oauthError("not_found", 404);
  const origin = publicOrigin(request);
  return oauthJson({ resource: `${origin}/api/mcp`, resource_name: "Novera", authorization_servers: [origin], bearer_methods_supported: ["header"] });
}
