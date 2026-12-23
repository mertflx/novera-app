// node --test src/lib/icon.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { iconCandidates, imageType, manifestHref, manifestIcons } from "./icon.ts";

const PAGE = "https://site.com/app/sayfa";

test("ikon etiketleri: sıralama, tırnaksız öznitelik, varlıklar ve tekrar", () => {
  const html = `
    <link rel="stylesheet" href="/a.css">
    <link href="/kucuk.png" sizes="16x16" rel="icon">
    <link rel=icon href=/buyuk.png sizes=192x192>
    <link rel='shortcut icon' href='favicon.ico?a=1&amp;b=2'>
    <link rel="mask-icon" href="/maske.svg">
    <link rel="icon" type="image/svg+xml" href="/logo.svg">
    <LINK REL="Apple-Touch-Icon" HREF="//cdn.site.com/elma.png">
    <link rel="icon" href="/buyuk.png" sizes="192x192">
    <link rel="icon" href="javascript:alert(1)"><link rel="icon" href="data:text/html,x"><link rel="icon" href="">
    <!-- <link rel="icon" href="/yorum.png"> -->
    <script>const s = '<link rel="icon" href="/betik.png">';</script>`;
  assert.deepEqual(iconCandidates(html, PAGE), [
    "https://cdn.site.com/elma.png",
    "https://site.com/logo.svg",
    "https://site.com/buyuk.png",
    "https://site.com/kucuk.png",
    "https://site.com/app/favicon.ico?a=1&b=2",
  ]);
  assert.deepEqual(iconCandidates(`<link rel="icon" href="data:image/png;base64,AAAA">`, PAGE), ["data:image/png;base64,AAAA"]);
  assert.deepEqual(iconCandidates("<html></html>", PAGE), []);
});

test("manifest adresi ve ikonları", () => {
  assert.equal(manifestHref(`<link crossorigin rel="manifest" href="../m.webmanifest">`, PAGE), "https://site.com/m.webmanifest");
  assert.equal(manifestHref(`<link rel="icon" href="/a.png">`, PAGE), null);
  const icons = [
    { src: "k.png", sizes: "48x48" },
    { src: "m.png", sizes: "1024x1024", purpose: "maskable" },
    { src: "b.png", sizes: "512x512", purpose: "any maskable" },
    { sizes: "96x96" },
    null,
  ];
  assert.deepEqual(manifestIcons({ icons }, "https://site.com/x/m.json"), ["https://site.com/x/b.png", "https://site.com/x/k.png"]);
  assert.deepEqual(manifestIcons({ icons: [icons[1]] }, "https://site.com/m.json"), ["https://site.com/m.png"]);
  for (const bad of [null, "x", {}, { icons: "x" }]) assert.deepEqual(manifestIcons(bad, PAGE), []);
});

test("görsel türü baytlardan tanınır", () => {
  const bytes = (s: string) => Buffer.from(s, "latin1");
  const cases: [string, string | null][] = [
    ["\x89PNG\r\n\x1a\n....", "image/png"],
    ["\xff\xd8\xff\xe0", "image/jpeg"],
    ["GIF89a..", "image/gif"],
    ["RIFF....WEBPVP8 ", "image/webp"],
    ["\0\0\x01\0\x01\0", "image/x-icon"],
    ["\0\0\0\x1cftypavif\0\0\0\0", "image/avif"],
    [`<svg xmlns="http://www.w3.org/2000/svg"/>`, "image/svg+xml"],
    [`\xef\xbb\xbf <?xml version="1.0"?>\n<!-- not -->\n<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "a.dtd">\n<svg>`, "image/svg+xml"],
    ["<!doctype html><html><svg></svg></html>", null],
    ["<html></html>", null],
    ["<!-- <svg> --><html>", null],
    ["", null],
  ];
  for (const [raw, want] of cases) assert.equal(imageType(bytes(raw)), want, JSON.stringify(raw));
});
