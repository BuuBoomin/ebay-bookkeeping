import { explainDataError } from "@/lib/data-errors";
import { adminClient } from "@/lib/supabase/admin";
import { readSecretKey } from "@/lib/supabase/secret-key";
import { BACKGROUND_EVERY_MINUTES, backgroundUrl } from "./background-url";

export type BackgroundStatus =
  | { state: "no-key" }
  | { state: "bad-key"; problem: string }
  | { state: "needs-script" }
  | { state: "error"; message: string }
  | { state: "no-cron" }
  | { state: "waiting" }
  | { state: "not-answering"; lastCalledAt: string }
  | { state: "on"; lastRunAt: string };

/**
 * Tells the database where to call (when there's a secret key) and reports
 * how background checks are going, and when it looked.
 */
export async function backgroundReport(
  requestOrigin: string,
): Promise<{ status: BackgroundStatus; now: number }> {
  const status = await backgroundStatus(requestOrigin);
  return { status, now: Date.now() };
}

export async function backgroundStatus(requestOrigin: string, now = Date.now()): Promise<BackgroundStatus> {
  const { key, problem } = readSecretKey();
  if (problem) return { state: "bad-key", problem };
  const admin = key ? adminClient() : null;
  if (!admin) return { state: "no-key" };

  const { data, error } = await admin
    .rpc("background_sync_register", { p_url: backgroundUrl(requestOrigin) })
    .single();
  if (error) {
    if (explainDataError(error).kind === "missing") return { state: "needs-script" };
    if (/api key|jwt|unauthori[sz]ed|invalid.*key/i.test(error.message)) {
      return {
        state: "bad-key",
        problem:
          "Supabase didn't accept SUPABASE_SECRET_KEY. Copy it again from Project Settings → API Keys (Secret keys) in this same Supabase project, then redeploy.",
      };
    }
    return { state: "error", message: error.message };
  }
  if (!data.cron_available || !data.scheduled) return { state: "no-cron" };

  const age = (t: string | null) => (t ? now - new Date(t).getTime() : Number.POSITIVE_INFINITY);
  const window = (BACKGROUND_EVERY_MINUTES * 2 + 5) * 60_000;
  if (data.last_run_at && age(data.last_run_at) < window) return { state: "on", lastRunAt: data.last_run_at };
  // The database called, but the site didn't answer (or turned the password down).
  if (data.last_called_at && age(data.last_called_at) < window && age(data.last_run_at) > age(data.last_called_at) + 120_000) {
    return { state: "not-answering", lastCalledAt: data.last_called_at };
  }
  return { state: "waiting" };
}
