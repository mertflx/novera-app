import type { Project } from "./types";

/** Kullanıcının sürükleyerek belirlediği sıra; eşitse oluşturulma zamanı. */
export const sortProjects = (rows: Project[]) =>
  [...rows].sort((a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at));

const HEX = /^#[0-9A-Fa-f]{6}$/;
export const isHexColor = (v: string) => HEX.test(v);

/** Seçilen görseli kare kırpıp küçültür ve veritabanına sığacak bir data URL'e çevirir. */
export async function fileToLogo(file: File, size = 128): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  // Safari WebP kodlamayı desteklemeyebilir; o durumda PNG döner — ikisi de kabul edilir.
  const webp = canvas.toDataURL("image/webp", 0.85);
  const out = webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
  if (out.length > 80000) return canvas.toDataURL("image/jpeg", 0.8);
  return out;
}
