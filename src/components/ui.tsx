import { ChevronRight, Plus } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import type { Period } from "@/lib/periods";

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="mb-4 flex items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-0.5 text-sm text-muted">{subtitle}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function AddButton({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="btn btn-primary h-10 shrink-0 px-3.5 text-sm">
      <Plus size={18} aria-hidden />
      {label}
    </Link>
  );
}

export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link href={href} className="mb-3 inline-flex items-center text-sm text-muted hover:text-fg">
      ‹ {label}
    </Link>
  );
}

/** Horizontally scrolling chips that switch the date range via ?period=. */
export function PeriodPicker({
  periods,
  current,
  basePath,
  params = {},
}: {
  periods: Period[];
  current: Period;
  basePath: string;
  params?: Record<string, string>;
}) {
  return (
    <div className="no-scrollbar -mx-4 mb-4 flex gap-2 overflow-x-auto px-4">
      {periods.map((p) => {
        const query = new URLSearchParams({ ...params, period: p.key });
        return (
          <Link
            key={p.key}
            href={`${basePath}?${query}`}
            className="chip"
            aria-current={p.key === current.key ? "true" : undefined}
            replace
            scroll={false}
          >
            {p.name}
          </Link>
        );
      })}
    </div>
  );
}

export function StatTile({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "positive" | "negative";
}) {
  return (
    <div className="card p-4">
      <p className="text-[13px] text-muted">{label}</p>
      <p
        className={`num mt-1 text-xl font-semibold tracking-tight ${
          tone === "positive" ? "text-positive" : tone === "negative" ? "text-negative" : ""
        }`}
      >
        {value}
      </p>
      {hint ? <p className="mt-0.5 text-xs text-muted">{hint}</p> : null}
    </div>
  );
}

export function List({ children }: { children: ReactNode }) {
  return <ul className="card divide-y divide-line overflow-hidden">{children}</ul>;
}

export function ListRow({
  href,
  title,
  meta,
  amount,
  sub,
  subTone,
  badge,
}: {
  href: string;
  title: string;
  meta?: ReactNode;
  amount: string;
  sub?: string;
  subTone?: "positive" | "negative";
  badge?: ReactNode;
}) {
  return (
    <li>
      <Link
        href={href}
        className="flex items-center gap-3 px-4 py-3 transition-colors hover:bg-surface-2 active:bg-surface-2"
      >
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{title}</p>
          {meta ? <p className="mt-0.5 truncate text-[13px] text-muted">{meta}</p> : null}
        </div>
        <div className="shrink-0 text-right">
          <p className="num font-medium">{amount}</p>
          {sub ? (
            <p
              className={`num text-[13px] ${
                subTone === "positive"
                  ? "text-positive"
                  : subTone === "negative"
                    ? "text-negative"
                    : "text-muted"
              }`}
            >
              {sub}
            </p>
          ) : null}
          {badge}
        </div>
        <ChevronRight size={16} className="shrink-0 text-muted/60" aria-hidden />
      </Link>
    </li>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="card flex flex-col items-center px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      {body ? <p className="mt-1 max-w-sm text-sm text-muted">{body}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "accent" | "muted";
}) {
  const styles = {
    neutral: "bg-surface-2 text-fg",
    accent: "bg-accent-soft text-accent-strong",
    muted: "bg-surface-2 text-muted",
  }[tone];
  return (
    <span className={`inline-block rounded-md px-1.5 py-0.5 text-[11px] font-medium ${styles}`}>
      {children}
    </span>
  );
}

/** Placeholder shown while a page's data loads. */
export function LoadingList({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mb-4 h-8 w-40 animate-pulse rounded-lg bg-surface-2" />
      <div className="mb-4 flex gap-2">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="h-9 w-24 animate-pulse rounded-full bg-surface-2" />
        ))}
      </div>
      <div className="card divide-y divide-line">
        {Array.from({ length: rows }, (_, i) => (
          <div key={i} className="flex items-center justify-between px-4 py-4">
            <div className="h-4 w-1/2 animate-pulse rounded bg-surface-2" />
            <div className="h-4 w-16 animate-pulse rounded bg-surface-2" />
          </div>
        ))}
      </div>
    </div>
  );
}

export function LoadingForm() {
  return (
    <div aria-busy="true" aria-label="Loading" className="space-y-4">
      <div className="h-8 w-48 animate-pulse rounded-lg bg-surface-2" />
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i}>
          <div className="mb-2 h-4 w-24 animate-pulse rounded bg-surface-2" />
          <div className="h-11 animate-pulse rounded-xl bg-surface-2" />
        </div>
      ))}
    </div>
  );
}
