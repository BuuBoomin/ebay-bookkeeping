// Copies the picture reader (Tesseract OCR) into public/ocr so it's served
// from this site: pictures are read on the phone, and nothing is fetched
// from anyone else's servers. Runs automatically before every build.
import { copyFileSync, mkdirSync } from "node:fs";

const OUT = "public/ocr";
const FILES = [
  ["node_modules/tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["node_modules/tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  ["node_modules/tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "eng.traineddata.gz"],
];

mkdirSync(OUT, { recursive: true });
for (const [from, to] of FILES) copyFileSync(from, `${OUT}/${to}`);
console.log(`Copied the picture reader to ${OUT}`);
