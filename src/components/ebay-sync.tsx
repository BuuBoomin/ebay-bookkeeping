"use client";

import { LoaderCircle, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { syncEbayNow } from "@/lib/ebay/actions";

type Props = {
  lastSyncedAt: string | null;
  /** The first import hasn't finished. */
  importing: boolean;
  needsReconnect: boolean;
  lastError: string | null;
  /** Show the Sync now button (Settings). */
  showButton?: boolean;
};

type Phase =
  | { kind: "idle" }
  | { kind: "checking"; imported: number }
  | { kind: "done"; added: number; updated: number }
  | { kind: "error"; message: string }
  | { kind: "reconnect"; message: string };

const STALE_MS = 2 * 60_000;

function ago(iso: string | null, now: number): string {
  if (!iso) return "never";
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return new Date(iso).toLocaleDateString();
}

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/**
 * Checks eBay for new sales when the page opens (if it hasn't checked in the
 * last couple of minutes) and shows how it went.
 */
export function EbaySync({ lastSyncedAt, importing, needsReconnect, lastError, showButton }: Props) {
  const router = useRouter();
  const [phase, setPhase] = useState<Phase>(
    needsReconnect
      ? { kind: "reconnect", message: lastError ?? "eBay needs you to sign in again." }
      : { kind: "idle" },
  );
  const [synced, setSynced] = useState(lastSyncedAt);
  const [now, setNow] = useState<number | null>(null);
  const running = useRef(false);

  const run = useCallback(
    async (force: boolean) => {
      if (running.current) return;
      running.current = true;
      let imported = 0;
      let added = 0;
      let updated = 0;
      setPhase({ kind: "checking", imported: 0 });
      try {
        // The first import comes in a chunk at a time.
        for (let round = 0; round < 30; round++) {
          const outcome = await syncEbayNow(force || round > 0);
          if (outcome.status === "ok") {
            added += outcome.added;
            updated += outcome.updated;
            imported += outcome.added;
            setSynced(outcome.lastSyncedAt);
            if (outcome.added || outcome.updated) router.refresh();
            if (outcome.more) {
              setPhase({ kind: "checking", imported });
              continue;
            }
            setPhase({ kind: "done", added, updated });
          } else if (outcome.status === "fresh") {
            setSynced(outcome.lastSyncedAt);
            setPhase({ kind: "done", added, updated });
          } else if (outcome.status === "busy") {
            setPhase({ kind: "done", added, updated });
          } else if (outcome.status === "reconnect") {
            setPhase({ kind: "reconnect", message: outcome.message });
          } else if (outcome.status === "error") {
            setPhase({ kind: "error", message: outcome.message });
          } else {
            setPhase({ kind: "idle" });
          }
          break;
        }
      } catch {
        setPhase({ kind: "error", message: "Couldn't reach the site. Check your connection." });
      } finally {
        running.current = false;
        setNow(Date.now());
      }
    },
    [router],
  );

  useEffect(() => {
    const first = setTimeout(() => {
      setNow(Date.now());
      const stale = !lastSyncedAt || Date.now() - new Date(lastSyncedAt).getTime() > STALE_MS;
      if (!needsReconnect && (importing || stale)) void run(false);
    }, 0);
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
    // Only when the page first opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  let text: React.ReactNode;
  switch (phase.kind) {
    case "checking":
      text = (
        <>
          <LoaderCircle size={14} className="animate-spin" aria-hidden />
          {importing || phase.imported
            ? `Bringing in your eBay sales…${phase.imported ? ` ${phase.imported} so far` : ""}`
            : "Checking eBay for new sales…"}
        </>
      );
      break;
    case "done":
      text =
        phase.added > 0
          ? `${plural(phase.added, "new eBay sale")} added${phase.updated ? `, ${plural(phase.updated, "sale")} updated` : ""}.`
          : phase.updated > 0
            ? `${plural(phase.updated, "eBay sale")} updated.`
            : `eBay is up to date · checked ${now ? ago(synced, now) : ""}`;
      break;
    case "error":
      text = (
        <>
          Couldn&rsquo;t check eBay: {phase.message}{" "}
          {!showButton ? (
            <Link href="/settings#ebay" className="underline">
              Settings
            </Link>
          ) : null}
        </>
      );
      break;
    case "reconnect":
      text = (
        <>
          {phase.message}{" "}
          <a href="/marketplace/connect" className="font-medium text-accent underline">
            Sign in to eBay again
          </a>
        </>
      );
      break;
    default:
      text = now ? `eBay checked ${ago(synced, now)}` : " ";
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <p
        role="status"
        className={`flex items-center gap-1.5 text-[13px] ${
          phase.kind === "error" || phase.kind === "reconnect" ? "text-negative" : "text-muted"
        }`}
      >
        {text}
      </p>
      {showButton && phase.kind !== "reconnect" ? (
        <button
          type="button"
          onClick={() => run(true)}
          disabled={phase.kind === "checking"}
          className="btn btn-secondary h-9 px-3 text-sm"
        >
          <RefreshCw size={15} aria-hidden className={phase.kind === "checking" ? "animate-spin" : ""} />
          Sync now
        </button>
      ) : null}
    </div>
  );
}
