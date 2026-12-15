"use client";

import { Check, Copy } from "lucide-react";
import { useRef, useState } from "react";

export function CopyScript({ sql }: { sql: string }) {
  const [copied, setCopied] = useState(false);
  const textRef = useRef<HTMLTextAreaElement>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(sql);
    } catch {
      // Older browsers: select the text so the person can copy it themselves.
      textRef.current?.select();
      document.execCommand("copy");
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  }

  return (
    <div>
      <button type="button" onClick={copy} className="btn btn-primary w-full sm:w-auto">
        {copied ? <Check size={18} aria-hidden /> : <Copy size={18} aria-hidden />}
        {copied ? "Copied" : "Copy the setup script"}
      </button>
      <p role="status" className="sr-only">
        {copied ? "Setup script copied" : ""}
      </p>
      <label htmlFor="setup-sql" className="label mt-5">
        The script
      </label>
      <textarea
        id="setup-sql"
        ref={textRef}
        readOnly
        value={sql}
        rows={14}
        spellCheck={false}
        className="input font-mono text-xs leading-relaxed"
      />
    </div>
  );
}
