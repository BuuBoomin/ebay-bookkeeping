"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { getContext, getSession } from "@/lib/session";
import { type SyncOutcome, syncEbay } from "./sync";

/** Bring in new and changed eBay orders. */
export async function syncEbayNow(force: boolean): Promise<SyncOutcome> {
  const ctx = await getContext();
  const outcome = await syncEbay(
    {
      supabase: ctx.supabase,
      userId: ctx.userId,
      timeZone: ctx.timeZone,
      taxYearStartMonth: ctx.taxYearStartMonth,
      rememberTimeZone: ctx.timeZoneKnown,
    },
    {
      force: Boolean(force),
      // For testing: a shorter time limit per check.
      budgetMs: Number(process.env.EBAY_SYNC_BUDGET_MS) || undefined,
    },
  );
  if (outcome.status === "ok" && (outcome.added || outcome.updated || outcome.listingsChanged)) {
    revalidatePath("/", "layout");
  }
  return outcome;
}

/** Forget the eBay sign-in. Imported sales stay. */
export async function disconnectEbay() {
  const { supabase, userId } = await getSession();
  await supabase.from("ebay_connections").delete().eq("user_id", userId);
  revalidatePath("/", "layout");
  redirect("/settings?ebay=disconnected#ebay");
}
