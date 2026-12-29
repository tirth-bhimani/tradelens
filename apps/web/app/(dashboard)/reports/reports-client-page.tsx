"use client";

import React, { useState } from "react";
import { generateWeeklyReportAction } from "@/lib/reports/report-actions";
import { WeeklyReportSummary } from "@/lib/reports/report-types";
import { ReportCard } from "@/components/reports/report-card";
import { WeeklySummaryView } from "@/components/reports/weekly-summary-view";
import { FileText, Sparkles } from "lucide-react";

interface ReportsClientPageProps {
  lastTrade?: string | null;
  children: React.ReactNode;
  initialReports: WeeklyReportSummary[];
  initialLatest: WeeklyReportSummary | null;
}

function monday(date: string) {
  const day = new Date(date);
  day.setUTCDate(day.getUTCDate() - (day.getUTCDay() + 6) % 7);
  return day.toISOString().slice(0, 10);
}

export function ReportsClientPage({ initialReports, initialLatest, lastTrade, children }: ReportsClientPageProps) {
  const [reports, setReports] = useState<WeeklyReportSummary[]>(initialReports);
  const [selectedReport, setSelectedReport] = useState<WeeklyReportSummary | null>(
    initialLatest || initialReports[0] || null
  );

  const [date, setDate] = useState(lastTrade ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const week = date ? monday(date) : "";

  async function generate() {
    setBusy(true);
    setError(null);
    try {
      const result = await generateWeeklyReportAction(week);
      const report = result.report;
      if (!result.success || !report) {
        setError(result.error || "Unable to generate report.");
        return;
      }
      setReports(prev => [report, ...prev.filter(r => r.week_start_date !== report.week_start_date)]
        .sort((a, b) => b.week_start_date.localeCompare(a.week_start_date)));
      setSelectedReport(report);
    } catch {
      setError("Unable to generate report. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Banner (Hidden in print) */}
      <div className="page-intro print:hidden">

        <div className="intro-layout">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-small bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 text-ui tabular-nums font-medium">
              <FileText className="w-3.5 h-3.5 text-emerald-500" />
              <span>AUTOMATED PERFORMANCE AUDIT &amp; PDF EXPORT</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Weekly Reports &amp; Intelligence Digest
            </h1>
            <p className="text-ui md:text-copy text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Synthesizes execution data, statutory brokerage drag, rule adherence, and psychological tilt
              into actionable performance audits and high-resolution exportable PDFs.
            </p>
          </div>
        </div>
      </div>

      {children}
      {lastTrade && (
        <div className="surface-panel p-5 space-y-3 print:hidden">
          <p className="text-ui">Choose any trading date to generate a Monday–Sunday report. The latest closed trade was on {lastTrade}.</p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="text-ui font-semibold">
              Trading date
              <input type="date" value={date} disabled={busy}
                onChange={event => { setDate(event.target.value); setError(null); }}
                className="ml-2 rounded-small border border-slate-300 bg-transparent px-3 py-2" />
            </label>
            {week && <span className="text-ui">Week starting {week} (UTC)</span>}
            <button type="button" className="button-primary" disabled={busy || !week} onClick={generate}>
              <Sparkles className="h-4 w-4" />
              {busy ? "Generating…" : "Generate Report"}
            </button>
          </div>
          {error && <p role="alert" className="text-ui text-rose-600 dark:text-rose-300">{error}</p>}
        </div>
      )}

      {reports.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Archive Weeks List (Hidden in print) */}
          <div className="lg:col-span-4 space-y-3 print:hidden">
            <div className="flex items-center justify-between px-1">
              <span className="text-ui font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Report Archive ({reports.length})
              </span>
            </div>

            <div className="space-y-2.5">
              {reports.map((rep) => (
                <ReportCard
                  key={rep.id}
                  report={rep}
                  isSelected={selectedReport?.id === rep.id}
                  onSelect={(r) => setSelectedReport(r)}
                />
              ))}
            </div>
          </div>

          {/* Right Column: Active Weekly Report Viewer (Takes full width in print) */}
          <div className="lg:col-span-8 print:col-span-12">
            {selectedReport ? (
              <WeeklySummaryView report={selectedReport} />
            ) : (
              <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-400">
                Select a report from the archive to view details.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
