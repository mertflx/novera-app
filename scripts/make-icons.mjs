// Marka işaretinden PWA / favicon PNG'lerini üretir:  node scripts/make-icons.mjs
import { readFile, mkdir, writeFile } from "node:fs/promises";
import sharp from "sharp";

const mark = await readFile("public/brand/novera-mark.svg", "utf8");
const inner = mark.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");

const BG = "#C9DCFF";

/** Açık mavi karo üzerinde ortalanmış işaret. scale = işaretin (kare) viewBox'ının karo genişliğine oranı */
function tile(size, scale, radius = 0) {
  const w = size * scale;
  const x = (size - w) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
  <rect width="${size}" height="${size}" rx="${radius}" fill="${BG}"/>
  <svg x="${x}" y="${x}" width="${w}" height="${w}" viewBox="0 0 100 100">${inner}</svg>
</svg>`;
}

await mkdir("public/icons", { recursive: true });
const out = [
  ["public/icons/icon-192.png", tile(192, 0.68)],
  ["public/icons/icon-512.png", tile(512, 0.68)],
  ["public/icons/maskable-512.png", tile(512, 0.54)],
  ["public/icons/apple-touch-icon.png", tile(180, 0.66)],
  // Favicon: açık ve koyu sekmede okunsun diye yuvarlatılmış karo, dışı şeffaf
  ["src/app/icon.png", tile(64, 0.78, 14)],
];
for (const [file, svg] of out) {
  await sharp(Buffer.from(svg)).png().toFile(file);
}
// Bildirim rozeti: tek renk beyaz işaret, şeffaf zemin
const mono = mark.replace(/fill="#1437B8"/g, 'fill="#fff"');
await sharp(Buffer.from(mono), { density: 300 }).resize(96, 96, { fit: "contain", background: "#0000" }).png().toFile("public/icons/badge-96.png");
await writeFile("public/brand/novera-mark-mono.svg", mono.replace(/#fff/g, "currentColor"));
console.log("ikonlar üretildi");
