import React from "react";
import { getWeeklyReportsAction } from "@/lib/reports/report-actions";
import { ReportsClientPage } from "./reports-client-page";
import { requireUser } from "@/lib/supabase/server";
import { emptyJournalMessage } from "@/components/trades/analytics-empty";

async function latestClose() {
  try {
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("trades").select("exit_time")
      .eq("user_id", user.id).not("import_id", "is", null)
      .order("exit_time", { ascending: false }).limit(1);
    if (error || !data) return undefined;
    return data.length ? new Date(data[0].exit_time).toISOString().slice(0, 10) : null;
  } catch {
    return undefined;
  }
}

export const metadata = {
  title: "Weekly Performance Reports | TradeLens",
  description: "Automated weekly trading performance digest, rule adherence, behavioral leak diagnosis, and PDF export.",
};

export default async function ReportsPage() {
  const [{ reports, latest, error }, lastTrade] = await Promise.all([getWeeklyReportsAction(), latestClose()]);
  if (error) return <p role="alert">Unable to load reports. Refresh the page to retry.</p>;

  return (
    <ReportsClientPage initialReports={reports} initialLatest={latest} lastTrade={lastTrade}>
      {lastTrade === undefined ? <p role="alert">Unable to load trades. Refresh the page to retry.</p>
        : !lastTrade && !reports.length ? await emptyJournalMessage() : null}
    </ReportsClientPage>
  );
}
