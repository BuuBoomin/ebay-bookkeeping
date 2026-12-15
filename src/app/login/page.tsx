import { ReceiptText } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { APP_NAME } from "@/lib/app";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4 py-10">
      <div className="mb-6 text-center">
        <span
          aria-hidden
          className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-accent text-xl font-bold text-accent-fg"
        >
              <ReceiptText size={24} strokeWidth={2.25} />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{APP_NAME}</h1>
        <p className="mt-1 text-sm text-muted">Your sales, purchases and expenses in one place.</p>
      </div>
      <LoginForm />
      <p className="mt-5 text-center text-[13px] text-muted">
        Trouble signing in?{" "}
        <Link href="/setup-check" className="text-accent underline-offset-2 hover:underline">
          Check the site&rsquo;s setup
        </Link>
      </p>
    </main>
  );
}
