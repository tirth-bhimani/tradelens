import { ImportsManager } from "@/components/trades/imports-manager";
import { getRecentImports } from "@/lib/trades/actions";
import { getCurrentProfile } from "@/lib/auth/actions";
import { UploadCloud } from "lucide-react";
import { AdherenceScorecard } from "@/components/rules/adherence-scorecard";
import { getUserRules } from "@/lib/rules/rulebook-actions";
import { evaluateClientAdherence } from "@/lib/rules/adherence-evaluator";
import { getUserTradesAction } from "@/lib/trades/actions";

export const dynamic = "force-dynamic";

export default async function ImportsPage() {
  const { user } = await getCurrentProfile();
  const { imports, error: importsError } = await getRecentImports();
  const { rules } = await getUserRules();
  const { trades } = await getUserTradesAction();
  const adherenceReport = evaluateClientAdherence(trades, rules);

  return (
    <div className="space-y-8">
      {/* Page Title & Context Header */}
      <div className="page-intro space-y-1.5">
        <div className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-small bg-blue-50 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 text-accent dark:text-sky-400 text-ui font-bold uppercase tracking-wider">
          <UploadCloud className="w-3.5 h-3.5" />
          <span>Ingestion Pipeline</span>
        </div>
        <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
          Tradebook Imports
        </h1>
        <p className="text-ui sm:text-copy text-slate-600 dark:text-slate-300 max-w-2xl leading-relaxed">
          Upload your raw broker trade executions. TradeLens sanitizes the data against formula injection, stores it in private tenant-isolated storage, and prepares it for deterministic FIFO pairing.
        </p>
      </div>

      {/* Reactive Imports Manager (Upload + Live History Table) */}
      <ImportsManager initialImports={imports} importsError={importsError} />

      {/* Post-Import Execution Adherence Scorecard: Only display if user has imported trades */}
      {trades && trades.length > 0 && (
        <div className="space-y-3 pt-4 border-t border-slate-200 dark:border-slate-800">
          <AdherenceScorecard report={adherenceReport} />
        </div>
      )}
    </div>
  );
}
