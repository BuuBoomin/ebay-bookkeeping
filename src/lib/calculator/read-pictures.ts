"use client";

// Reads the words in your pictures on this phone, with Tesseract OCR served
// from this site (public/ocr). The pictures never leave the device: they're
// drawn onto a canvas here, read, and forgotten.

const MAX_SIDE = 2000;

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      resolve(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That picture couldn't be opened."));
    };
    img.src = url;
  });
}

/** Grey, and light text turned dark, which OCR reads far better (dark-mode screenshots). */
async function prepare(file: File): Promise<HTMLCanvasElement> {
  const img = await loadImage(file);
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return canvas;
  g.drawImage(img, 0, 0, canvas.width, canvas.height);
  const image = g.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  let total = 0;
  for (let i = 0; i < px.length; i += 4) {
    const grey = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    px[i] = px[i + 1] = px[i + 2] = grey;
    total += grey;
  }
  if (total / (px.length / 4) < 110) {
    for (let i = 0; i < px.length; i += 4) px[i] = px[i + 1] = px[i + 2] = 255 - px[i];
  }
  g.putImageData(image, 0, 0);
  return canvas;
}

/** The text in each picture, in order. Calls onProgress with a short status line. */
export async function readPictures(files: File[], onProgress: (status: string) => void): Promise<string[]> {
  onProgress("Getting the picture reader ready…");
  const { createWorker, OEM } = await import("tesseract.js");
  const base = `${window.location.origin}/ocr`;
  const worker = await createWorker("eng", OEM.LSTM_ONLY, {
    workerPath: `${base}/worker.min.js`,
    corePath: base,
    langPath: base,
    workerBlobURL: false,
  });
  try {
    const texts: string[] = [];
    for (const [i, file] of files.entries()) {
      onProgress(files.length > 1 ? `Reading picture ${i + 1} of ${files.length}…` : "Reading the picture…");
      const { data } = await worker.recognize(await prepare(file));
      texts.push(data.text);
    }
    return texts;
  } finally {
    await worker.terminate();
  }
}
