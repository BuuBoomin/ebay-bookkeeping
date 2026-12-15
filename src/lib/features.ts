// Switches for the deal analyzer and Ask Resale Ledger, set in Vercel's
// environment variables. Turning one off hides its buttons and pages without
// touching any records.
//
//   RESALE_FEATURE_ANALYZE=on     shows "Analyze a listing" (off unless set)
//   RESALE_FEATURE_ASSISTANT=off  hides "Ask Resale Ledger" (on unless set)
//   RESALE_FEATURE_CLOUD_AI       reserved: there's no AI provider yet, so
//                                 nothing is ever sent to one.

function setting(name: string, fallback: boolean): boolean {
  const value = (process.env[name] ?? "").trim().toLowerCase();
  return value === "" ? fallback : value !== "off";
}

export function features() {
  return {
    analyze: setting("RESALE_FEATURE_ANALYZE", false),
    assistant: setting("RESALE_FEATURE_ASSISTANT", true),
    cloudAi: false,
  };
}
