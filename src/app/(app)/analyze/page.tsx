import { notFound } from "next/navigation";
import { Suspense } from "react";
import { LoadingForm, PageHeader } from "@/components/ui";
import { features } from "@/lib/features";
import { getContext } from "@/lib/session";
import { AnalyzeClient } from "./analyze-client";

export default function AnalyzePage() {
  return (
    <Suspense
      fallback={
        <>
          <PageHeader title="Analyze a listing" />
          <LoadingForm />
        </>
      }
    >
      <Analyze />
    </Suspense>
  );
}

async function Analyze() {
  if (!features().analyze) notFound();
  const ctx = await getContext();
  return <AnalyzeClient currency={ctx.currency} />;
}
