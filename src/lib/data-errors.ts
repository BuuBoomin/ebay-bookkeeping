export type DataError = { message: string; code?: string | null };

export type DataErrorExplanation = {
  kind: "missing" | "blocked" | "signed-out" | "other";
  title: string;
  body: string;
  showSetupScript: boolean;
};

const RUN_SCRIPT =
  "In Supabase, open SQL Editor, paste in the setup script and tap Run. It's safe to run more than once: it adds whatever is missing and keeps your data.";

/** What a database error means for the person using the site, and what to do. */
export function explainDataError(error: DataError): DataErrorExplanation {
  const code = error.code ?? "";
  const message = error.message ?? "";

  if (
    code === "PGRST205" ||
    code === "PGRST204" ||
    code === "PGRST202" ||
    code === "42P01" ||
    code === "42703" ||
    code === "42883" ||
    /could not find the (table|function|'[^']+' column)|does not exist/i.test(message)
  ) {
    return {
      kind: "missing",
      title: "Your database isn't set up yet",
      body: `Some of the tables or reports this site needs are missing. ${RUN_SCRIPT}`,
      showSetupScript: true,
    };
  }
  if (code === "42501" || /permission denied/i.test(message)) {
    return {
      kind: "blocked",
      title: "Your database is blocking the site",
      body: `The database doesn't give signed-in users access to the tables. ${RUN_SCRIPT}`,
      showSetupScript: true,
    };
  }
  if (code.startsWith("PGRST3") || /jwt/i.test(message)) {
    return {
      kind: "signed-out",
      title: "Your sign-in has expired",
      body: "Sign out in Settings, then sign back in.",
      showSetupScript: false,
    };
  }
  return {
    kind: "other",
    title: "Couldn't load your data",
    body: "The database sent back an error. Try again in a moment; if it keeps happening, run the setup check.",
    showSetupScript: false,
  };
}
