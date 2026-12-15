"use client";

import { Home, LayoutList, Receipt, ShoppingBag, Tag } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";

const TABS: { href: string; label: string; icon: typeof Home; also?: string[] }[] = [
  { href: "/", label: "Home", icon: Home },
  { href: "/sales", label: "Sales", icon: Tag },
  { href: "/purchases", label: "Purchases", icon: ShoppingBag },
  // Stock lives under Listings.
  { href: "/listings", label: "Listings", icon: LayoutList, also: ["/stock"] },
  { href: "/expenses", label: "Expenses", icon: Receipt },
];

function isActive(pathname: string | null, { href, also = [] }: (typeof TABS)[number]) {
  if (pathname === null) return false;
  if (href === "/") return pathname === "/";
  return [href, ...also].some((path) => pathname === path || pathname.startsWith(`${path}/`));
}

// The current path is only known at request time, so each nav renders
// first without a highlighted tab, then highlights it once it's known.

/** Bottom tab bar on phones. */
export function TabBar() {
  return (
    <Suspense fallback={<TabBarView pathname={null} />}>
      <TabBarLive />
    </Suspense>
  );
}

function TabBarLive() {
  return <TabBarView pathname={usePathname()} />;
}

function TabBarView({ pathname }: { pathname: string | null }) {
  return (
    <nav
      aria-label="Main"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="mx-auto grid max-w-md grid-cols-5">
        {TABS.map((tab) => {
          const { href, label, icon: Icon } = tab;
          const active = isActive(pathname, tab);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium ${
                  active ? "text-accent" : "text-muted"
                }`}
              >
                <Icon size={22} strokeWidth={active ? 2.25 : 1.75} aria-hidden />
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** Links in the header on larger screens. */
export function TopLinks() {
  return (
    <Suspense fallback={<TopLinksView pathname={null} />}>
      <TopLinksLive />
    </Suspense>
  );
}

function TopLinksLive() {
  return <TopLinksView pathname={usePathname()} />;
}

function TopLinksView({ pathname }: { pathname: string | null }) {
  return (
    <nav aria-label="Main" className="hidden md:block">
      <ul className="flex items-center gap-1">
        {TABS.map((tab) => {
          const { href, label } = tab;
          const active = isActive(pathname, tab);
          return (
            <li key={href}>
              <Link
                href={href}
                aria-current={active ? "page" : undefined}
                className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                  active ? "bg-accent-soft text-accent-strong" : "text-muted hover:text-fg"
                }`}
              >
                {label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
