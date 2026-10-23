"use client";

import React, { useState } from "react";
import Link from "next/link";
import { WeeklyReportSummary } from "@/lib/reports/report-types";
import { ReportCard } from "@/components/reports/report-card";
import { WeeklySummaryView } from "@/components/reports/weekly-summary-view";
import { FileText, Calendar, Sparkles, UploadCloud } from "lucide-react";

interface ReportsClientPageProps {
  initialReports: WeeklyReportSummary[];
  initialLatest: WeeklyReportSummary | null;
}

export function ReportsClientPage({ initialReports, initialLatest }: ReportsClientPageProps) {
  const [reports, setReports] = useState<WeeklyReportSummary[]>(initialReports);
  const [selectedReport, setSelectedReport] = useState<WeeklyReportSummary | null>(
    initialLatest || initialReports[0] || null
  );

  const handleReportGenerated = (newReport: WeeklyReportSummary) => {
    setReports((prev) => [newReport, ...prev]);
    setSelectedReport(newReport);
  };

  return (
    <div className="space-y-6">
      {/* Top Banner (Hidden in print) */}
      <div className="card-luminous p-6 sm:p-7 relative overflow-hidden transition-colors border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-[#090e1a] shadow-sm print:hidden">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-20 -top-20 w-80 h-80 rounded-full bg-emerald-500/10 dark:bg-emerald-600/10 blur-3xl"
        />

        <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-5">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center space-x-1.5 px-2.5 py-1 rounded-[5px] bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-300 text-xs font-mono font-medium">
              <FileText className="w-3.5 h-3.5 text-emerald-500" />
              <span>AUTOMATED PERFORMANCE AUDIT &amp; PDF EXPORT</span>
            </div>
            <h1 className="text-2xl md:text-3xl font-extrabold tracking-tight text-slate-900 dark:text-white">
              Weekly Reports &amp; Intelligence Digest
            </h1>
            <p className="text-xs md:text-sm text-slate-600 dark:text-slate-400 leading-relaxed max-w-xl">
              Synthesizes execution data, statutory brokerage drag, rule adherence, and psychological tilt
              into actionable performance audits and high-resolution exportable PDFs.
            </p>
          </div>
        </div>
      </div>

      {/* Main Layout: Clean Empty State or Archive List + Viewer */}
      {reports.length === 0 ? (
        <div className="card-luminous p-8 sm:p-12 text-center space-y-4 border border-dashed border-slate-300 dark:border-white/[0.12] rounded-[8px] bg-slate-50/50 dark:bg-[#070b14]">
          <div className="w-14 h-14 rounded-[8px] bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-900/60 mx-auto flex items-center justify-center shadow-sm">
            <FileText className="w-7 h-7" />
          </div>
          <div className="max-w-md mx-auto space-y-1.5">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
              No Weekly Reports Generated Yet
            </h2>
            <p className="text-xs sm:text-sm text-slate-600 dark:text-slate-400 leading-relaxed font-sans">
              Your weekly performance archive is clean and private. Once you import broker tradebooks, TradeLens compiles automated weekly performance audits, rule adherence scores, and exportable PDFs.
            </p>
          </div>
          <div className="pt-2 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/imports"
              className="kiro-btn-cta !h-9 !px-4 text-xs font-bold inline-flex items-center space-x-1.5 shadow-[0_0_15px_-3px_rgba(43,127,255,0.4)]"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Import Tradebook</span>
            </Link>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Archive Weeks List (Hidden in print) */}
          <div className="lg:col-span-4 space-y-3 print:hidden">
            <div className="flex items-center justify-between px-1">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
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
              <WeeklySummaryView
                report={selectedReport}
                onReportGenerated={handleReportGenerated}
              />
            ) : (
              <div className="p-12 text-center rounded-2xl bg-white dark:bg-[#0c1222] border border-slate-200 dark:border-slate-800 text-slate-400">
                Select a report from the archive to view details.
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
