import Link from "next/link";
import { getRecentImports } from "@/lib/trades/actions";

export async function emptyJournalMessage() {
  const { imports, error } = await getRecentImports();
  if (error) return <p role="alert">Unable to load upload history. Refresh the page to retry.</p>;

  const pending = imports.some(row => row.status === "uploaded");
  const completed = imports.some(row => row.status === "completed");
  return (
    <div className="surface-panel p-8 space-y-3 text-center">
      <h2 className="font-bold">{imports.length ? "No closed trades yet" : "No tradebooks yet"}</h2>
      <p className="text-ui text-slate-600 dark:text-slate-400">
        {pending ? "A saved file still needs processing. Choose Retry import in Upload History."
          : completed ? "Your tradebook is imported. Analytics needs matching buy and sell fills to form a closed trade."
          : imports.length ? "Check the processing status and any row errors in Upload History."
          : "Import a broker CSV with closed trades to start your analysis."}
      </p>
      <Link href="/imports" className="button-primary">{imports.length ? "View Upload History" : "Import Tradebook"}</Link>
    </div>
  );
}
