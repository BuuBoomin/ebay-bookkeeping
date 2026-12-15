export const BACKGROUND_PATH = "/api/background/ebay-sync";
/** How often the database calls the site (see the background sync migration). */
export const BACKGROUND_EVERY_MINUTES = 10;

/**
 * The address the database should call: the site's main (production)
 * address on Vercel, so it isn't a preview that needs a Vercel sign-in.
 */
export function backgroundUrl(requestOrigin: string, env: Record<string, string | undefined> = process.env): string {
  const override = env.BACKGROUND_SYNC_ORIGIN?.trim();
  const production = env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  const origin = override || (production ? `https://${production}` : requestOrigin);
  return `${origin.replace(/\/+$/, "")}${BACKGROUND_PATH}`;
}
