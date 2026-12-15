"use client";

import { Camera, FileText, X } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const MAX_BYTES = 10 * 1024 * 1024;
const MAX_SIDE = 1600;

/** Shrink a phone photo to a sensible size before uploading it. */
async function prepare(file: File): Promise<{ blob: Blob; ext: string; type: string }> {
  if (file.type === "application/pdf") return { blob: file, ext: "pdf", type: file.type };
  try {
    const bitmap = await createImageBitmap(file);
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", 0.82),
    );
    if (blob) return { blob, ext: "jpg", type: "image/jpeg" };
  } catch {
    // Fall through and upload the original file.
  }
  const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
  return { blob: file, ext, type: file.type || "image/jpeg" };
}

export function ReceiptInput({
  userId,
  initialPath,
  initialUrl,
  error: fieldError,
}: {
  userId: string;
  initialPath: string | null;
  initialUrl: string | null;
  error?: string;
}) {
  const inputId = useId();
  const [path, setPath] = useState(initialPath);
  const [previewUrl, setPreviewUrl] = useState(initialUrl);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Free the in-memory preview when it's replaced or the form closes.
  useEffect(() => {
    return () => {
      if (previewUrl?.startsWith("blob:")) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  async function onFile(file: File | undefined) {
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const { blob, ext, type } = await prepare(file);
      if (blob.size > MAX_BYTES) {
        setError("That file is over 10 MB. Try a smaller photo.");
        return;
      }
      const newPath = `${userId}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await createClient()
        .storage.from("receipts")
        .upload(newPath, blob, { contentType: type, upsert: false });
      if (uploadError) {
        setError("The receipt didn't upload. Check your connection and try again.");
        return;
      }
      setPath(newPath);
      setPreviewUrl(URL.createObjectURL(blob));
    } finally {
      setUploading(false);
    }
  }

  const isPdf = path?.endsWith(".pdf");

  return (
    <div>
      <span className="label">Receipt</span>
      <input type="hidden" name="receipt_path" value={path ?? ""} />

      {path && previewUrl ? (
        <div className="flex items-center gap-3">
          <a href={previewUrl} target="_blank" rel="noreferrer" className="shrink-0">
            {isPdf ? (
              <span className="flex h-20 w-20 flex-col items-center justify-center gap-1 rounded-xl border border-line bg-surface-2 text-xs text-muted">
                <FileText size={22} aria-hidden />
                PDF
              </span>
            ) : (
              // eslint-disable-next-line @next/next/no-img-element -- signed, private URL
              <img
                src={previewUrl}
                alt="Receipt"
                className="h-20 w-20 rounded-xl border border-line object-cover"
              />
            )}
          </a>
          <div className="flex flex-col gap-1.5">
            <label htmlFor={inputId} className="btn btn-secondary h-9 cursor-pointer px-3 text-sm">
              Replace
            </label>
            <button
              type="button"
              className="btn h-9 px-3 text-sm text-muted hover:text-negative"
              onClick={() => {
                setPath(null);
                setPreviewUrl(null);
              }}
            >
              <X size={16} aria-hidden /> Remove
            </button>
          </div>
        </div>
      ) : (
        <label
          htmlFor={inputId}
          className="btn btn-secondary w-full cursor-pointer border-dashed sm:w-auto"
          aria-disabled={uploading}
        >
          <Camera size={18} aria-hidden />
          {uploading ? "Uploading…" : "Add receipt photo"}
        </label>
      )}

      <input
        id={inputId}
        type="file"
        accept="image/*,application/pdf"
        className="sr-only"
        disabled={uploading}
        onChange={(e) => {
          void onFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
      {error || fieldError ? (
        <p className="mt-1 text-sm text-negative">{error ?? fieldError}</p>
      ) : null}
    </div>
  );
}
