"use server";

import type { Answer, ExactSalesResult } from "@/lib/assistant/answers";
import { findMyExactSales, runLedgerQuery, validateQuery } from "@/lib/assistant/tools";
import { features } from "@/lib/features";
import { getContext } from "@/lib/session";

// A simple brake on runaway requests from one person on one server.
const WINDOW_MS = 60_000;
const MAX_PER_WINDOW = 40;
const recent = new Map<string, number[]>();

function tooMany(userId: string): boolean {
  const now = Date.now();
  const times = (recent.get(userId) ?? []).filter((t) => now - t < WINDOW_MS);
  times.push(now);
  recent.set(userId, times);
  if (recent.size > 5_000) recent.clear();
  return times.length > MAX_PER_WINDOW;
}

const SLOW_DOWN = "That's a lot of questions in a minute. Wait a moment and try again.";

/** Runs one of the allowed read-only lookups for the signed-in person. */
export async function askLedger(input: unknown): Promise<Answer> {
  if (!features().assistant) return { label: "My business", text: "Ask Resale Ledger is turned off." };
  const query = validateQuery(input);
  if (!query) return { label: "My business", text: "That isn't something I can look up." };
  const ctx = await getContext();
  if (tooMany(ctx.userId)) return { label: "My business", text: SLOW_DOWN };
  return runLedgerQuery(ctx, query);
}

/** Your own past sales of exactly this item, for the deal analyzer. */
export async function searchMySales(input: unknown): Promise<ExactSalesResult> {
  if (!features().analyze) return { status: "unavailable", message: "The deal analyzer is turned off." };
  const query = validateQuery({ ...(input && typeof input === "object" ? input : {}), op: "findMyExactSales" });
  if (!query || query.op !== "findMyExactSales") {
    return { status: "unavailable", message: "Enter the item's exact name or barcode first." };
  }
  const ctx = await getContext();
  if (tooMany(ctx.userId)) return { status: "unavailable", message: SLOW_DOWN };
  return findMyExactSales(ctx, query);
}
