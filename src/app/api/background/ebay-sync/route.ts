import { after, type NextRequest } from "next/server";
import { explainDataError } from "@/lib/data-errors";
import { runBackgroundSync } from "@/lib/ebay/background";
import { ebayConfig } from "@/lib/ebay/config";
import { adminClient } from "@/lib/supabase/admin";

// The check runs after the reply, for up to this long.
export const maxDuration = 60;

// Your Supabase database calls this every 10 minutes (pg_cron and pg_net),
// with the password it keeps. The site then checks eBay for everyone who has
// it connected.
export async function POST(request: NextRequest) {
  const admin = adminClient();
  if (!admin) {
    return Response.json({ error: "Background sync needs SUPABASE_SECRET_KEY in Vercel." }, { status: 503 });
  }
  const token = (request.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return Response.json({ error: "Missing password." }, { status: 401 });

  const { data: ok, error } = await admin.rpc("background_sync_check", { p_token: token });
  if (error) return Response.json({ error: explainDataError(error).title }, { status: 503 });
  if (!ok) return Response.json({ error: "Wrong password." }, { status: 401 });
  if (!ebayConfig()) return Response.json({ ok: true, checked: 0, note: "eBay isn't set up." });

  after(async () => {
    try {
      const results = await runBackgroundSync(admin);
      const added = results.reduce((n, r) => n + r.added, 0);
      const updated = results.reduce((n, r) => n + r.updated, 0);
      const statuses = results.map((r) => r.status).join(", ") || "nobody to check";
      console.log(`Background eBay check: ${statuses}; ${added} added, ${updated} updated.`);
    } catch (err) {
      console.error("Background eBay check failed:", err instanceof Error ? err.message : err);
    }
  });
  return Response.json({ ok: true }, { status: 202 });
}
