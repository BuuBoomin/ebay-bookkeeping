import type { Metadata } from "next";
import { APP_NAME } from "@/lib/app";

export const metadata: Metadata = { title: "Privacy" };

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-lg px-4 py-10 text-sm leading-relaxed">
      <h1 className="text-2xl font-semibold tracking-tight">Privacy</h1>
      <p className="mt-1 text-muted">{APP_NAME} is a private bookkeeping site for one seller.</p>

      <h2 className="mt-6 font-semibold">What it keeps</h2>
      <p className="mt-1">
        The records you enter (purchases, what you paid for each eBay listing, sales, expenses and receipt photos) and, if you
        connect eBay, figures from your eBay orders: order and item numbers, item titles, sale dates
        and amounts (price, postage, eBay fees and refunds), and the cost of postage labels bought on
        eBay for those orders; and a copy of your active eBay listings (item numbers, titles, prices,
        quantities, watcher and bid counts, and links to their photos), which is removed as listings
        end and when you disconnect eBay. It does not keep buyers&rsquo; names,
        usernames, addresses, email addresses or phone numbers.
      </p>

      <h2 className="mt-6 font-semibold">Who can see it</h2>
      <p className="mt-1">
        Only you, after signing in. Records are stored in a private database where each account
        can only read its own rows. Nothing is sold, shared or used for advertising.
      </p>

      <h2 className="mt-6 font-semibold">eBay access</h2>
      <p className="mt-1">
        Connecting eBay lets this site read your orders, your listings, the payments for postage
        labels you buy on eBay, and your eBay username. It only reads: it can&rsquo;t list, change or
        cancel anything. The sign-in eBay gives the site is stored
        encrypted. You can disconnect in Settings at any time, or remove the site&rsquo;s access in
        your eBay account settings.
      </p>

      <h2 className="mt-6 font-semibold">Deleting your data</h2>
      <p className="mt-1">
        You can delete any record in the site. Disconnecting eBay deletes the stored eBay sign-in.
        When eBay reports that a member has closed their account, there is nothing to remove,
        because no information about other eBay members is kept.
      </p>
    </main>
  );
}
