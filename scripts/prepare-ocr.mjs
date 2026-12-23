import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const fromTesseract = createRequire(require.resolve("tesseract.js"));
const core = dirname(fromTesseract.resolve("tesseract.js-core"));
const output = new URL("../public/ocr/v1/", import.meta.url);
mkdirSync(output, { recursive: true });

copyFileSync(require.resolve("tesseract.js/dist/worker.min.js"), new URL("worker.min.js", output));
copyFileSync(require.resolve("tesseract.js/LICENSE.md"), new URL("tesseract-license.txt", output));
copyFileSync(join(core, "LICENSE"), new URL("tesseract-core-license.txt", output));
for (const variant of ["lstm", "simd-lstm", "relaxedsimd-lstm"]) {
  const file = `tesseract-core-${variant}.wasm.js`;
  copyFileSync(join(core, file), new URL(file, output));
}
for (const lang of ["tur", "eng"]) {
  const file = `${lang}.traineddata.gz`;
  copyFileSync(require.resolve(`@tesseract.js-data/${lang}/4.0.0_best_int/${file}`), new URL(file, output));
}
