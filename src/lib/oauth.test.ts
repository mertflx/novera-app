// node --test src/lib/oauth.test.ts
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { CLIENT_ID, openCode, parseAuthRequest, redirectClient, redirectWith, sealCode } from "./oauth.ts";

const SECRET = "x".repeat(40);
const TOKEN = `nvr_${"a".repeat(48)}`;
const VERIFIER = "v".repeat(43);
const REDIRECT = "https://claude.ai/api/mcp/auth_callback";
const params = {
  client_id: CLIENT_ID,
  response_type: "code",
  redirect_uri: REDIRECT,
  code_challenge: createHash("sha256").update(VERIFIER).digest("base64url"),
  code_challenge_method: "S256",
  state: "s&1",
};
const request = parseAuthRequest(params)!;

test("yalnızca bilinen dönüş adresleri kabul edilir", () => {
  assert.equal(redirectClient(REDIRECT), "Claude");
  assert.equal(redirectClient("https://chatgpt.com/connector/oauth/abc_1-2"), "ChatGPT");
  assert.equal(redirectClient("https://chatgpt.com/connector_platform_oauth_redirect"), "ChatGPT");
  assert.ok(redirectClient("http://localhost:4321/callback"));
  for (const bad of [
    "https://evil.example/api/mcp/auth_callback",
    "https://claude.ai.evil.example/api/mcp/auth_callback",
    "https://claude.ai@evil.example/api/mcp/auth_callback",
    "https://chatgpt.com/connector/oauth/a/../../share/x",
    "https://chatgpt.com/share/x",
    "http://claude.ai/api/mcp/auth_callback",
    "https://localhost.evil.example/",
    "javascript:alert(1)",
    `${REDIRECT}#x`,
    null,
  ]) assert.equal(redirectClient(bad), null, String(bad));
});

test("eksik ya da zayıf yetki isteği reddedilir", () => {
  assert.ok(request);
  for (const patch of [{ client_id: "x" }, { response_type: "token" }, { code_challenge_method: "plain" }, { code_challenge: "" }, { code_challenge: undefined }, { redirect_uri: ["a"] }, { state: ["a"] }]) {
    assert.equal(parseAuthRequest({ ...params, ...patch }), null, JSON.stringify(patch));
  }
});

test("kod yalnızca doğru doğrulayıcı, adres, gizli değer ve süreyle açılır", () => {
  const code = sealCode(SECRET, TOKEN, request, 1000);
  const good = { code, verifier: VERIFIER, redirectUri: REDIRECT };
  assert.equal(openCode(SECRET, good, 1000), TOKEN);
  assert.equal(openCode(SECRET, good, 1000 + 60_001), null);
  assert.equal(openCode(SECRET, { ...good, verifier: "w".repeat(43) }, 1000), null);
  assert.equal(openCode(SECRET, { ...good, redirectUri: "http://localhost/" }, 1000), null);
  assert.equal(openCode("y".repeat(40), good, 1000), null);
  assert.equal(openCode(SECRET, { ...good, code: `${code.slice(0, -2)}AA` }, 1000), null);
  assert.equal(openCode(SECRET, { ...good, code: "kisa" }, 1000), null);
  assert.ok(!code.includes(TOKEN) && !Buffer.from(code, "base64url").toString("latin1").includes("nvr_"));
});

test("dönüş adresine state korunarak yazılır", () => {
  const url = new URL(redirectWith(request, { code: "abc" }));
  assert.equal(url.origin + url.pathname, REDIRECT);
  assert.equal(url.searchParams.get("code"), "abc");
  assert.equal(url.searchParams.get("state"), "s&1");
});
