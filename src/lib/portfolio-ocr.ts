import { createWorker, OEM, PSM, type Worker } from "tesseract.js";
import { normaliseHoldings, readNumber, type ReadHolding } from "./holding-import";

type Word = { text: string; x: number; y: number; width: number; height: number };

function wordsFromTsv(tsv: string): Word[] {
  return tsv.split("\n").flatMap((line) => {
    const c = line.split("\t");
    if (c[0] !== "5" || Number(c[10]) < 20 || !c[11]?.trim()) return [];
    return [{ text: c[11].trim(), x: Number(c[6]), y: Number(c[7]), width: Number(c[8]), height: Number(c[9]) }];
  });
}

const middle = (w: Word) => w.y + w.height / 2;
const folded = (s: string) => s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/\u0131/g, "i");
const amountWord = (s: string) => /^[₺£$]?\d[\d.,]*$/.test(s);

export async function readPortfolioOcr(
  tsv: string, width: number, readAmount: (word: Word) => Promise<number | null>,
): Promise<ReadHolding[]> {
  const words = wordsFromTsv(tsv);
  const headings = words.flatMap((word) => {
    if (word.x > width * .35) return [];
    const line = folded(words.filter((w) => w.x < width * .55 && Math.abs(middle(w) - middle(word)) < word.height * .4)
      .sort((a, b) => a.x - b.x).map((w) => w.text).join(" "));
    let market;
    if (/\b(?:fonlari|tefas|funds)\b/.test(line)) market = "FUND";
    else if (/\b(?:bist|borsa istanbul)\b/.test(line)) market = "BIST";
    else if (/\b(?:abd hisseleri|us stocks)\b/.test(line)) market = "US";
    else if (/\b(?:listeler|kripto|nakit|watchlist)\b/.test(line)) market = "SKIP";
    return market ? [{ y: word.y, market }] : [];
  }).sort((a, b) => b.y - a.y);

  const rows: ReadHolding[] = [];
  for (const word of words) {
    if (word.x < width * .08 || word.x > width * .45 || rows.length >= 60) continue;
    const symbol = word.text.replace(/™/g, "M");
    if (!/^[A-Z][A-Z0-9]{1,9}(?:\.IS)?$/.test(symbol) || /^(?:TL|TRY|USD|EUR|BIST|TEFAS|ABD)$/.test(symbol)) continue;
    if (headings.some((h) => Math.abs(h.y - word.y) < word.height)) continue;
    const section = headings.find((h) => h.y < word.y)?.market;
    if (section === "SKIP") continue;

    const valueWord = words.filter((w) => w.x > width * .55 && w.x + w.width > width * .8 &&
      Math.abs(middle(w) - middle(word)) <= word.height && amountWord(w.text))
      .sort((a, b) => Math.abs(middle(a) - middle(word)) - Math.abs(middle(b) - middle(word)))[0];
    if (!valueWord) continue;
    const priceWord = words.find((w) => Math.abs(w.x - word.x) < word.height && w.y >= word.y + word.height &&
      w.y < word.y + word.height * 2.7 && amountWord(w.text));
    const market = section ?? (valueWord.text.startsWith("$") || priceWord?.text.startsWith("$") ? "US"
      : /^\p{Sc}/u.test(valueWord.text) || /^\p{Sc}/u.test(priceWord?.text ?? "") || priceWord ? "BIST" : undefined);
    if (!market || (!priceWord && market !== "FUND")) continue;
    const value = await readAmount(valueWord);
    const price = market === "FUND" ? null : priceWord ? await readAmount(priceWord) : null;
    rows.push({ symbol, market, value, price });
  }
  return rows;
}

async function readMidasAmount(worker: Worker, canvas: HTMLCanvasElement, word: Word) {
  const text = word.text.replace(/^£/, "₺");
  if (/^[₺$]\d[\d.,]*[,.]\d{2,}$/.test(text)) return readNumber(text);

  // The currency glyph can look like a digit to OCR. Read the numeric part
  // again, cropping the glyph along the first gap between printed characters.
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.getImageData(word.x, word.y, word.width, word.height).data;
  let start = 0;
  for (let x = Math.floor(word.height * .25); x < Math.min(word.width, word.height); x++) {
    let ink = false;
    for (let y = 0; y < word.height; y++) {
      if (pixels[(y * word.width + x) * 4] < 180) { ink = true; break; }
    }
    if (!ink) { start = x; break; }
  }
  if (!start) return null;
  const crop = document.createElement("canvas");
  const padding = 10;
  crop.width = word.width - start + padding * 2;
  crop.height = word.height + padding * 2;
  const out = crop.getContext("2d")!;
  out.fillStyle = "#fff";
  out.fillRect(0, 0, crop.width, crop.height);
  out.drawImage(canvas, word.x + start, word.y, word.width - start, word.height, padding, padding, word.width - start, word.height);
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SINGLE_LINE, tessedit_char_whitelist: "0123456789.," });
  const { data } = await worker.recognize(crop);
  const number = data.text.trim();
  if (!/^(?:\d{1,3}(?:\.\d{3})*|\d+)[,.]\d{2}$/.test(number)) return null;
  return readNumber(number);
}

export async function importWithOcr(canvas: HTMLCanvasElement) {
  let stop!: (reason: Error) => void;
  const failed = new Promise<never>((_, reject) => { stop = reject; });
  const timer = window.setTimeout(() => stop(new Error("OCR timed out")), 45000);
  const options = {
    workerPath: "/ocr/v1/worker.min.js", corePath: "/ocr/v1", langPath: "/ocr/v1", workerBlobURL: false,
    errorHandler: (error: unknown) => stop(new Error(String(error))),
  };
  const creating = createWorker("tur+eng", OEM.LSTM_ONLY, options);
  let worker: Worker | undefined;
  try {
    const active = await Promise.race([creating, failed]);
    worker = active;
    return await Promise.race([failed, scanCanvas(active, canvas)]);
  } finally {
    window.clearTimeout(timer);
    if (worker) await worker.terminate();
    else void creating.then((late) => late.terminate()).catch(() => {});
  }
}

async function scanCanvas(worker: Worker, canvas: HTMLCanvasElement) {
  const ctx = canvas.getContext("2d")!;
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const { data } = pixels;
  const dark = data[0] + data[1] + data[2] < 384;
  for (let i = 0; i < data.length; i += 4) {
    const gray = (data[i] + data[i + 1] + data[i + 2]) / 3;
    data[i] = data[i + 1] = data[i + 2] = dark ? 255 - gray : gray;
  }
  ctx.putImageData(pixels, 0, 0);
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
  const result = await worker.recognize(canvas, {}, { tsv: true });
  const rows = await readPortfolioOcr(result.data.tsv ?? "", canvas.width, (word) => readMidasAmount(worker, canvas, word));
  return normaliseHoldings(rows);
}
