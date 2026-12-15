import Link from "next/link";
import type { ReactNode } from "react";
import type { BackgroundStatus } from "@/lib/ebay/background-status";
import { BACKGROUND_EVERY_MINUTES } from "@/lib/ebay/background-url";

function ago(iso: string, now: number): string {
  const minutes = Math.round((now - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return `${Math.round(minutes / 60)} h ago`;
}

const script = (
  <Link href="/setup-check/script" className="font-medium underline">
    Get the setup script
  </Link>
);

/** One or two sentences on how background checks are going, and what to do next. */
export function describeBackgroundStatus(
  status: BackgroundStatus,
  now: number,
): { tone: "good" | "todo" | "bad"; text: ReactNode } {
  switch (status.state) {
    case "on":
      return {
        tone: "good",
        text: `Background sync is on: eBay is checked every ${BACKGROUND_EVERY_MINUTES} minutes, even when the site is closed. Last background check ${ago(status.lastRunAt, now)}.`,
      };
    case "waiting":
      return {
        tone: "good",
        text: `Background sync is set up. The first background check happens within ${BACKGROUND_EVERY_MINUTES} minutes.`,
      };
    case "no-key":
      return {
        tone: "todo",
        text: (
          <>
            Sales come in when you open the site. To bring them in every {BACKGROUND_EVERY_MINUTES}{" "}
            minutes even when it&rsquo;s closed,{" "}
            <Link href="/settings/ebay#background" className="font-medium underline">
              set up background sync
            </Link>
            .
          </>
        ),
      };
    case "bad-key":
      return { tone: "bad", text: <>Background sync: {status.problem}</> };
    case "needs-script":
      return {
        tone: "bad",
        text: <>Background sync: run the setup script in Supabase again to finish setting it up. {script}</>,
      };
    case "no-cron":
      return {
        tone: "bad",
        text: (
          <>
            Background sync: Supabase&rsquo;s Cron isn&rsquo;t on yet. In Supabase, open{" "}
            <strong>Integrations</strong>, find <strong>Cron</strong> and turn it on, then run the
            setup script again. {script}
          </>
        ),
      };
    case "not-answering":
      return {
        tone: "bad",
        text: (
          <>
            Background sync: your database tried to reach the site {ago(status.lastCalledAt, now)},
            but the site didn&rsquo;t answer. Check that SUPABASE_SECRET_KEY is set in Vercel and
            redeploy. If Vercel&rsquo;s Deployment Protection is on for your main address, turn it
            off for that address.
          </>
        ),
      };
    case "error":
      return {
        tone: "bad",
        text: <>Background sync: couldn&rsquo;t check how it&rsquo;s going. Supabase said: &ldquo;{status.message}&rdquo;</>,
      };
  }
}
