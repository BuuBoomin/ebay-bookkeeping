"use client";

import { Check, Copy } from "lucide-react";
import { useId, useRef, useState } from "react";

/** A read-only value with a Copy button, for pasting into another site. */
export function CopyField({ label, value }: { label: string; value: string }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      inputRef.current?.select();
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  }

  return (
    <div>
      <label htmlFor={id} className="label">
        {label}
      </label>
      <div className="flex gap-2">
        <input
          id={id}
          ref={inputRef}
          readOnly
          value={value}
          onFocus={(e) => e.currentTarget.select()}
          className="input min-w-0 flex-1 font-mono text-xs"
        />
        <button
          type="button"
          onClick={copy}
          className="btn btn-secondary shrink-0 px-3"
          aria-label={`Copy ${label}`}
        >
          {copied ? <Check size={16} aria-hidden /> : <Copy size={16} aria-hidden />}
          <span className="text-sm">{copied ? "Copied" : "Copy"}</span>
        </button>
      </div>
    </div>
  );
}
