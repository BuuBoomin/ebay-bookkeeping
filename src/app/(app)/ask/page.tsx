import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoadingForm, PageHeader } from "@/components/ui";
import { features } from "@/lib/features";
import { getContext } from "@/lib/session";
import { AskClient } from "./ask-client";

export default function AskPage() {
  return (
    <>
      <PageHeader title="Ask Resale Ledger" subtitle="Answers from your own records" />
      <Suspense fallback={<LoadingForm />}>
        <Ask />
      </Suspense>
    </>
  );
}

async function Ask() {
  const ctx = await getContext();
  if (!features().assistant) notFound();
  return <AskClient currency={ctx.currency} analyze={features().analyze} />;
}
