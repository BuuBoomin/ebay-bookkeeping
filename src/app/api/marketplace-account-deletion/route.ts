import { createHash } from "node:crypto";
import { type NextRequest, NextResponse } from "next/server";
import { deletionVerificationToken, EBAY_PATHS } from "@/lib/ebay/config";
import { originFromHeaders } from "@/lib/site-url";

// eBay requires every app to accept "marketplace account deletion"
// notifications before it turns on Production keys.
//
// 1. When you save this address in the eBay developer portal, eBay checks
//    it with GET ?challenge_code=..., and expects back the SHA-256 (hex) of
//    challenge code + verification token + this exact address.
// 2. After that, eBay POSTs a notice whenever any eBay member closes their
//    account, so apps can delete what they hold about that person. This site
//    keeps no buyer names, addresses or contact details, so there's nothing
//    to delete: it just says thanks.

export function GET(request: NextRequest) {
  const challengeCode = request.nextUrl.searchParams.get("challenge_code");
  if (!challengeCode) {
    return NextResponse.json(
      { message: "This address is for eBay's account deletion notifications." },
      { status: 400 },
    );
  }
  const endpoint = `${originFromHeaders(request.headers)}${EBAY_PATHS.deletion}`;
  const challengeResponse = createHash("sha256")
    .update(challengeCode)
    .update(deletionVerificationToken())
    .update(endpoint)
    .digest("hex");
  return NextResponse.json({ challengeResponse }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: NextRequest) {
  // Read and discard the notice; nothing here is stored about other members.
  await request.text().catch(() => "");
  return new NextResponse(null, { status: 204 });
}
