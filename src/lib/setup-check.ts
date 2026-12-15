// Checks the Supabase settings the site was deployed with, fixes common
// copy-and-paste slips, and explains anything it can't fix.

import { isLocalHost, normalizeSupabaseKey, normalizeSupabaseUrl } from "@/lib/supabase/normalize";

export { normalizeSupabaseKey, normalizeSupabaseUrl };

export type CheckStatus = "ok" | "warn" | "fail";
export type Check = { title: string; status: CheckStatus; detail: string };

const PROJECT_URL_EXAMPLE = "https://abcdefghijklmnopqrst.supabase.co";

export const RUN_SETUP_SCRIPT =
  "Run the database setup script: tap “Get the setup script” below, copy it, and run it in Supabase's SQL Editor. It's safe to run more than once.";

export function maskKey(key: string): string {
  if (key.length <= 24) return `${key.slice(0, 6)}…`;
  return `${key.slice(0, 18)}…${key.slice(-4)}`;
}

function jwtRole(key: string): string | null {
  try {
    const payload = key.split(".")[1];
    const json = JSON.parse(Buffer.from(payload.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString());
    return typeof json.role === "string" ? json.role : null;
  } catch {
    return null;
  }
}

export function describeUrl(raw: string | undefined): Check {
  const title = "Project URL";
  if (!raw || !raw.trim()) {
    return {
      title,
      status: "fail",
      detail: `NEXT_PUBLIC_SUPABASE_URL isn't set in Vercel. Add it (it looks like ${PROJECT_URL_EXAMPLE}), then redeploy.`,
    };
  }
  const used = normalizeSupabaseUrl(raw);
  if (!used) {
    return {
      title,
      status: "fail",
      detail: `NEXT_PUBLIC_SUPABASE_URL is “${raw}”, which isn't a web address. It should look like ${PROJECT_URL_EXAMPLE}.`,
    };
  }
  const host = new URL(used).hostname;
  if (/(^|\.)supabase\.com$/.test(host)) {
    return {
      title,
      status: "fail",
      detail:
        `NEXT_PUBLIC_SUPABASE_URL is a Supabase dashboard address (“${raw}”), not your project's URL. ` +
        `In Supabase, click Connect at the top of your project and copy the URL that looks like ${PROJECT_URL_EXAMPLE}.`,
    };
  }
  const fixed = used !== raw.trim();
  if (!host.endsWith(".supabase.co") && !isLocalHost(host)) {
    return {
      title,
      status: "warn",
      detail: `Using ${used}. It doesn't end in .supabase.co: fine for a custom domain, otherwise copy the Project URL again.`,
    };
  }
  return {
    title,
    status: fixed ? "warn" : "ok",
    detail: fixed
      ? `Your setting is “${raw}”. The site is using ${used} instead, which is the right form. You can correct it in Vercel, but you don't have to.`
      : `Using ${used}.`,
  };
}

export function describeKey(raw: string | undefined, variable: string): Check {
  const title = "Publishable key";
  if (!raw || !raw.trim()) {
    return {
      title,
      status: "fail",
      detail:
        "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY isn't set in Vercel. In Supabase, open Project Settings → API Keys, copy the publishable key (it starts with sb_publishable_), add it in Vercel, then redeploy.",
    };
  }
  const key = normalizeSupabaseKey(raw);
  const secretWarning =
    " Because it was in the website, anyone could have read it: in Supabase, open Project Settings → API Keys and replace (roll) it.";
  if (key.startsWith("sb_secret_")) {
    return {
      title,
      status: "fail",
      detail: `${variable} is your secret key (${maskKey(key)}). Use the publishable key instead (it starts with sb_publishable_).${secretWarning}`,
    };
  }
  if (key.startsWith("sb_publishable_")) {
    return { title, status: "ok", detail: `Using ${maskKey(key)} from ${variable}.` };
  }
  if (key.startsWith("eyJ")) {
    const role = jwtRole(key);
    if (role === "service_role") {
      return {
        title,
        status: "fail",
        detail: `${variable} is the service_role key. Use the publishable key (sb_publishable_…) or the anon key instead.${secretWarning}`,
      };
    }
    if (role === "anon") {
      return { title, status: "ok", detail: `Using the legacy anon key from ${variable}. That works.` };
    }
  }
  return {
    title,
    status: "fail",
    detail: `${variable} (“${maskKey(key)}”) doesn't look like a Supabase key. Copy the publishable key from Project Settings → API Keys; it starts with sb_publishable_.`,
  };
}

type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

function describeNetworkError(error: unknown): string {
  const cause = (error as { cause?: { code?: string } })?.cause?.code;
  if (cause === "ENOTFOUND" || cause === "EAI_AGAIN") {
    return "There's no server at that address. Check the project URL for typos, and that the project still exists in Supabase.";
  }
  if ((error as Error)?.name === "TimeoutError") {
    return "Supabase didn't answer within 10 seconds. If your project is paused, restore it in the Supabase dashboard.";
  }
  return `Couldn't connect (${cause ?? (error as Error)?.message ?? "unknown error"}). Check the project URL.`;
}

async function bodySnippet(res: Response): Promise<string> {
  const text = (await res.text().catch(() => "")).trim();
  if (!text) return "an empty reply";
  if (text.startsWith("<")) return "a web page";
  return `“${text.slice(0, 160).replace(/\s+/g, " ")}${text.length > 160 ? "…" : ""}”`;
}

/** Talk to Supabase the way the site does, and explain what comes back. */
export async function runConnectionChecks(
  url: string,
  key: string,
  fetchImpl: FetchLike = fetch,
  { database = true }: { database?: boolean } = {},
): Promise<Check[]> {
  const checks: Check[] = [];
  const headers = { apikey: key };
  const signal = () => AbortSignal.timeout(10_000);

  // 1. Supabase Auth (sign-in and sign-up)
  let res: Response;
  try {
    res = await fetchImpl(`${url}/auth/v1/settings`, { headers, redirect: "manual", signal: signal() });
  } catch (error) {
    checks.push({ title: "Connection to Supabase", status: "fail", detail: describeNetworkError(error) });
    return checks;
  }

  if (res.status >= 300 && res.status < 400) {
    checks.push({
      title: "Connection to Supabase",
      status: "fail",
      detail: `Supabase sent the request somewhere else (${res.headers.get("location") ?? "unknown"}). The project URL is probably wrong.`,
    });
    return checks;
  }
  if (res.status === 401 || res.status === 403) {
    checks.push({
      title: "Connection to Supabase",
      status: "fail",
      detail: `Supabase rejected the key (${await bodySnippet(res)}). Copy the publishable key again from Project Settings → API Keys, update it in Vercel, then redeploy.`,
    });
    return checks;
  }
  let settings: { external?: unknown; mailer_autoconfirm?: boolean; disable_signup?: boolean } | null = null;
  if (res.ok) {
    try {
      settings = await res.clone().json();
    } catch {
      settings = null;
    }
  }
  if (!settings || typeof settings !== "object" || !("external" in settings)) {
    checks.push({
      title: "Connection to Supabase",
      status: "fail",
      detail: `The project URL answered with HTTP ${res.status} and ${await bodySnippet(res)}, which isn't Supabase. The project URL is wrong: copy it again from Connect in your Supabase project.`,
    });
    return checks;
  }
  checks.push({ title: "Connection to Supabase", status: "ok", detail: "Connected, and Supabase accepted the key." });

  checks.push(
    settings.mailer_autoconfirm
      ? { title: "Confirm email", status: "ok", detail: "Off. New accounts can sign in straight away." }
      : {
          title: "Confirm email",
          status: "warn",
          detail:
            "On. Supabase's built-in email often can't send the confirmation email. Turn it off in Authentication → Sign In / Providers → Email.",
        },
  );
  checks.push(
    settings.disable_signup
      ? {
          title: "New sign-ups",
          status: "ok",
          detail: "Off. Nobody else can create an account. (Turn it on briefly if you need to create yours.)",
        }
      : {
          title: "New sign-ups",
          status: "warn",
          detail:
            "On. Once you've created your account, turn off “Allow new users to sign up” in Authentication → Sign In / Providers.",
        },
  );

  // 2. The database tables and reports from the setup script. (When someone
  // is signed in, the page checks these as them instead.)
  if (!database) return checks;
  try {
    const db = await fetchImpl(`${url}/rest/v1/settings?select=user_id&limit=1`, {
      headers,
      redirect: "manual",
      signal: signal(),
    });
    if (db.ok) {
      checks.push({ title: "Database tables", status: "ok", detail: "The setup script has been run." });
    } else {
      const body = await db.text().catch(() => "");
      checks.push(
        db.status === 404 || /PGRST205|could not find the table/i.test(body)
          ? {
              title: "Database tables",
              status: "fail",
              detail: `The tables don't exist yet. ${RUN_SETUP_SCRIPT}`,
            }
          : {
              title: "Database tables",
              status: "warn",
              detail: `Couldn't check the tables (HTTP ${db.status}${body ? `: ${body.slice(0, 120)}` : ""}).`,
            },
      );
    }
  } catch (error) {
    checks.push({ title: "Database tables", status: "warn", detail: describeNetworkError(error) });
  }

  try {
    const rpc = await fetchImpl(`${url}/rest/v1/rpc/period_summary`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: "{}",
      redirect: "manual",
      signal: signal(),
    });
    const body = await rpc.text().catch(() => "");
    // Signed-out visitors aren't allowed to run reports, so "permission
    // denied" means the report exists.
    if (rpc.ok || /42501|permission denied/i.test(body)) {
      checks.push({ title: "Reports", status: "ok", detail: "The overview reports are set up." });
    } else if (rpc.status === 404 || /PGRST202|could not find the function/i.test(body)) {
      checks.push({ title: "Reports", status: "fail", detail: `The overview reports are missing. ${RUN_SETUP_SCRIPT}` });
    } else {
      checks.push({ title: "Reports", status: "warn", detail: `Couldn't check the reports (HTTP ${rpc.status}).` });
    }
  } catch (error) {
    checks.push({ title: "Reports", status: "warn", detail: describeNetworkError(error) });
  }

  return checks;
}
