// Switches for the deal analyzer and Ask Resale Ledger, set in Vercel's
// environment variables. Both are on unless set to "off"; turning one off
// hides its buttons and pages without touching any records.
//
//   RESALE_FEATURE_ANALYZE=off    hides "Analyze a listing"
//   RESALE_FEATURE_ASSISTANT=off  hides "Ask Resale Ledger"
//   RESALE_FEATURE_CLOUD_AI       reserved: there's no AI provider yet, so
//                                 nothing is ever sent to one.

function on(name: string): boolean {
  return (process.env[name] ?? "").trim().toLowerCase() !== "off";
}

export function features() {
  return {
    analyze: on("RESALE_FEATURE_ANALYZE"),
    assistant: on("RESALE_FEATURE_ASSISTANT"),
    cloudAi: false,
  };
}
