// Copies the database setup script into the app so the /setup-check/script
// page can show it. Runs automatically before every build.
import { readFileSync, writeFileSync } from "node:fs";

const SOURCE = "supabase/migrations/20261215000000_bookkeeping.sql";
const sql = readFileSync(SOURCE, "utf8");
writeFileSync(
  "src/generated/setup-script.ts",
  `// Generated from ${SOURCE} by scripts/embed-setup-script.mjs. Don't edit.\n` +
    `export const SETUP_SCRIPT = ${JSON.stringify(sql)};\n`,
);
console.log(`Embedded ${SOURCE} (${sql.length} characters).`);
