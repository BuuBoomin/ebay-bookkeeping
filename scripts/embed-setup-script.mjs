// Copies the database setup script into the app so the /setup-check/script
// page can show it. It's every file in supabase/migrations, in order, so one
// paste sets up everything. Runs automatically before every build.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

export const MIGRATIONS = "supabase/migrations";

export function setupScript() {
  return readdirSync(MIGRATIONS)
    .filter((name) => name.endsWith(".sql"))
    .sort()
    .map((name) => readFileSync(`${MIGRATIONS}/${name}`, "utf8").trimEnd() + "\n")
    .join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const sql = setupScript();
  writeFileSync(
    "src/generated/setup-script.ts",
    `// Generated from ${MIGRATIONS} by scripts/embed-setup-script.mjs. Don't edit.\n` +
      `export const SETUP_SCRIPT = ${JSON.stringify(sql)};\n`,
  );
  console.log(`Embedded the setup script (${sql.length} characters).`);
}
