import { ReceiptText, Settings } from "lucide-react";
import Link from "next/link";
import { TabBar, TopLinks } from "@/components/nav";
import { APP_NAME } from "@/lib/app";

export default function AppLayout({ children }: LayoutProps<"/">) {
  return (
    <div className="min-h-dvh pb-[calc(4rem+env(safe-area-inset-bottom)+1rem)] md:pb-10">
      <header className="sticky top-0 z-20 border-b border-line bg-bg/85 pt-[env(safe-area-inset-top)] backdrop-blur">
        <div className="mx-auto flex h-14 max-w-3xl items-center justify-between gap-4 px-4">
          <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
            <span
              aria-hidden
              className="flex h-7 w-7 items-center justify-center rounded-lg bg-accent text-sm font-bold text-accent-fg"
            >
              <ReceiptText size={16} strokeWidth={2.25} />
            </span>
            {APP_NAME}
          </Link>
          <TopLinks />
          <Link
            href="/settings"
            aria-label="Settings"
            className="-mr-2 flex h-10 w-10 items-center justify-center rounded-lg text-muted hover:bg-surface-2 hover:text-fg"
          >
            <Settings size={20} aria-hidden />
          </Link>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-4 pt-5">{children}</main>
      <TabBar />
    </div>
  );
}
