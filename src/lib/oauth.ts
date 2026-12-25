// MCP istemcileri (ChatGPT, Claude) için küçük OAuth 2.1 katmanı: yetki kodu + PKCE (S256).
// Veritabanı tablosu yoktur. Kod, onayda üretilen MCP anahtarını taşıyan ve 60 sn geçerli şifreli bir pakettir.
// Aynı kod süresi içinde yeniden kullanılabilir; bunun için PKCE doğrulayıcısı da gerekir ve sonuç yine aynı anahtardır.
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const CLIENT_ID = "novera-mcp";
const CODE_TTL_MS = 60_000;
const S256 = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9._~-]{43,128}$/;

export type AuthRequest = { redirectUri: string; challenge: string; state: string | null; clientName: string };
type Params = Record<string, unknown>;

/** Ayarlı değilse OAuth kapalıdır; Authorization başlığı yine çalışır. */
export function oauthSecret(): string | null {
  const secret = process.env.OAUTH_SECRET?.trim() ?? "";
  return secret.length >= 32 ? secret : null;
}

/** Sitenin dışarıdan görünen adresi. Önünde başka bir vekil varsa APP_ORIGIN ile sabitlenir. */
export function publicOrigin(request: Request): string {
  const fixed = process.env.APP_ORIGIN?.trim();
  if (fixed && URL.canParse(fixed)) return new URL(fixed).origin;
  const url = new URL(request.url);
  const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host") ?? url.host;
  const proto = request.headers.get("x-forwarded-proto")?.split(",")[0].trim() ?? url.protocol.slice(0, -1);
  return `${proto}://${host}`;
}

/** Kod yalnızca bilinen istemcilere ya da kullanıcının kendi bilgisayarına gönderilir. İzinliyse istemcinin adı, değilse null. */
export function redirectClient(uri: unknown): string | null {
  if (typeof uri !== "string" || uri.length > 500 || !URL.canParse(uri)) return null;
  const url = new URL(uri);
  if (url.username || url.password || url.hash) return null;
  if (url.origin === "https://chatgpt.com" && (url.pathname === "/connector_platform_oauth_redirect" || /^\/connector\/oauth\/[\w-]+$/.test(url.pathname))) return "ChatGPT";
  if ((url.origin === "https://claude.ai" || url.origin === "https://claude.com") && url.pathname === "/api/mcp/auth_callback") return "Claude";
  if (url.protocol === "http:" && ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) return "Bu bilgisayardaki bir uygulama";
  return null;
}

/** /baglan adresinin ve onay isteğinin ortak denetimi. */
export function parseAuthRequest(p: Params): AuthRequest | null {
  const clientName = redirectClient(p.redirect_uri);
  if (!clientName || p.client_id !== CLIENT_ID || p.response_type !== "code" || p.code_challenge_method !== "S256") return null;
  if (typeof p.code_challenge !== "string" || !S256.test(p.code_challenge)) return null;
  if (p.state != null && (typeof p.state !== "string" || p.state.length > 2000)) return null;
  return { redirectUri: p.redirect_uri as string, challenge: p.code_challenge, state: (p.state as string | undefined) ?? null, clientName };
}

export function redirectWith(req: AuthRequest, values: Record<string, string>): string {
  const url = new URL(req.redirectUri);
  for (const [k, v] of Object.entries(values)) url.searchParams.set(k, v);
  if (req.state !== null) url.searchParams.set("state", req.state);
  return url.href;
}

const keyOf = (secret: string) => createHash("sha256").update(`novera-oauth-code:${secret}`).digest();

export function sealCode(secret: string, token: string, req: AuthRequest, now = Date.now()): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", keyOf(secret), iv);
  const body = Buffer.concat([cipher.update(JSON.stringify({ token, redirect: req.redirectUri, challenge: req.challenge, exp: now + CODE_TTL_MS }), "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64url");
}

/** Kod geçerliyse MCP anahtarı; bozuk, süresi geçmiş ya da başka istemciye aitse null. */
export function openCode(secret: string, p: { code: unknown; verifier: unknown; redirectUri: unknown }, now = Date.now()): string | null {
  if (typeof p.code !== "string" || p.code.length > 4000 || typeof p.verifier !== "string" || !VERIFIER.test(p.verifier)) return null;
  try {
    const raw = Buffer.from(p.code, "base64url");
    const decipher = createDecipheriv("aes-256-gcm", keyOf(secret), raw.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(raw.subarray(12, 28));
    const data = JSON.parse(Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString("utf8")) as { token: string; redirect: string; challenge: string; exp: number };
    if (now > data.exp || p.redirectUri !== data.redirect) return null;
    const given = createHash("sha256").update(p.verifier).digest();
    const wanted = Buffer.from(data.challenge, "base64url");
    return given.length === wanted.length && timingSafeEqual(given, wanted) ? data.token : null;
  } catch {
    return null;
  }
}

const NO_STORE = { "Cache-Control": "no-store" };
export const oauthError = (error: string, status = 400) => Response.json({ error }, { status, headers: NO_STORE });
export const oauthJson = (body: unknown, status = 200) => Response.json(body, { status, headers: NO_STORE });
