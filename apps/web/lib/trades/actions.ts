"use server";

import { revalidatePath } from "next/cache";
import { JOURNAL_UNAVAILABLE, journalRequest } from "./journal";
import { isUuid } from "@/lib/security/validation";
import { clearImports } from "@/lib/privacy/storage";
import { consumeRequest } from "@/lib/security/rate-limiter";
import { createClient, requireUser } from "@/lib/supabase/server";
import type { ImportRecord, IngestionSummary, RowIssue } from "./types";
import type { RoundTripTradeView, PsychologicalTag } from "./trade-filters";

export type { ImportRecord, IngestionSummary, RowIssue };

/**
 * Retrieves round-trip trades for the authenticated user from Supabase.
 */
export async function getUserTradesAction(): Promise<{
  trades: RoundTripTradeView[];
  isFromDb: boolean;
  error?: string | null;
}> {
  try {
    const { user, supabase } = await requireUser();

    // Strictly query real trades originating from an actual broker tradebook import
    const { data, error } = await supabase
      .from("trades")
      .select("*")
      .eq("user_id", user.id)
      .not("import_id", "is", null)
      .order("entry_time", { ascending: false });

    if (error) {
      return { trades: [], isFromDb: false, error: "Unable to load records." };
    }

    const tradeRows = data || [];

    if (tradeRows.length === 0) {
      return { trades: [], isFromDb: true, error: null };
    }

    const trades: RoundTripTradeView[] = tradeRows.map((t: any) => ({
      id: t.id,
      symbol: t.symbol,
      segment: (t.segment && t.segment.includes("EQUITY") ? "EQUITY" : "FNO") as any,
      entryTime: t.entry_time,
      exitTime: t.exit_time,
      quantity: Number(t.quantity),
      entryPrice: Number(t.entry_price),
      exitPrice: Number(t.exit_price),
      grossPnl: Number(t.gross_pnl),
      charges: Number(t.charges),
      netPnl: Number(t.net_pnl),
      returnPct: Number(
        (((Number(t.exit_price) - Number(t.entry_price)) / Number(t.entry_price)) * 100).toFixed(2)
      ),
      tags: (t.tags || []) as PsychologicalTag[],
      notes: t.notes || undefined,
    }));

    return { trades, isFromDb: true, error: null };
  } catch {
    return { trades: [], isFromDb: false, error: null };
  }
}

/**
 * Retrieves the recent import records for the authenticated user.
 */
export async function getRecentImports(): Promise<{
  imports: ImportRecord[];
  error?: string | null;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { imports: [], error: "Not authenticated" };
    }

    const { data, error } = await supabase
      .from("imports")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false });

    if (error) {
      return { imports: [], error: "Unable to load records." };
    }

    return { imports: (data as ImportRecord[]) || [], error: null };
  } catch (err) {
    const message = "Failed to load imports";
    return { imports: [], error: message };
  }
}

/**
 * Deletes an import and its corresponding storage file and cascaded raw_fills.
 */
export async function deleteImport(importId: string): Promise<{
  success: boolean;
  error?: string | null;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Not authenticated" };
    }

    if (!isUuid(importId)) return { success: false, error: "Invalid import." };
    const { data: owned, error } = await supabase.from("imports").select("id")
      .eq("id", importId).eq("user_id", user.id).single();
    if (error || !owned) return { success: false, error: "Import unavailable." };

    const removed = await journalRequest("remove", {
      user_id: user.id, import_id: importId,
    });
    if (!removed) return { success: false, error: JOURNAL_UNAVAILABLE };
    if (!removed.ok) return { success: false, error: "Journal deletion failed." };
    const cleanup = await supabase.storage.from("trade-imports").remove([user.id + "/" + importId + ".csv"]);
    if (cleanup.error) return { success: false, error: "Journal updated but file cleanup failed. Contact support." };

    revalidatePath("/imports");
    revalidatePath("/trades");
    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath("/reconciliation");
    return { success: true, error: null };
  } catch (err) {
    const message = "Failed to delete import";
    return { success: false, error: message };
  }
}

/**
 * Validates, deduplicates, and commits fills into raw_fills, updating imports record.
 */
export async function processImportBatch(
  importId: string,
  customMapping?: Record<string, string>
): Promise<{
  summary?: IngestionSummary;
  importRecord?: ImportRecord;
  error?: string | null;
}> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { error: "Not authenticated" };
    }

    if (!isUuid(importId)) return { error: "Invalid import." };
    // 1. Fetch import record to get file_name
    const { data: importRec, error: fetchErr } = await supabase
      .from("imports")
      .select("*")
      .eq("id", importId)
      .eq("user_id", user.id)
      .single();

    if (fetchErr || !importRec) {
      return { error: "Import record not found." };
    }

    if (!await consumeRequest(supabase, "parse")) return { error: "Import limit reached. Try again later." };
    // 2. Download sanitized CSV from storage
    const storagePath = `${user.id}/${importId}.csv`;
    const { data: fileBlob, error: downloadErr } = await supabase.storage
      .from("trade-imports")
      .download(storagePath);

    if (downloadErr || !fileBlob) {
      return { error: "Could not retrieve file." };
    }
    if (fileBlob.size > 25 * 1024 * 1024) return { error: "File too large." };
    const csvContent = await fileBlob.text();
    if (csvContent.includes("\0")) return { error: "Invalid CSV." };
    const response = await journalRequest("commit", {
      file_name: importRec.file_name,
      content: csvContent,
      custom_mapping: customMapping || null,
      import_id: importId,
      user_id: user.id,
    });
    if (!response) return { error: JOURNAL_UNAVAILABLE + " Check Upload History before uploading again." };
    if (!response.ok) return { error: "Unable to commit the tradebook. Check the imports page before retrying." };
    const record: ImportRecord = await response.json();
    if (record.id !== importId || record.user_id !== user.id) return { error: "Invalid import response." };
    if (record.status !== "completed") {
      revalidatePath("/imports");
      return { error: "No valid trades were imported. Check your CSV format." };
    }
    const summary: IngestionSummary = {
      import_id: record.id, user_id: user.id, file_name: record.file_name,
      broker: record.broker, status: record.status, total_rows: record.total_rows,
      imported_rows: record.imported_rows, skipped_rows: record.skipped_rows,
      error_report: record.error_report as RowIssue[],
    };
    revalidatePath("/", "layout");
    return { summary, importRecord: record };
  } catch (err) {
    const message = "Failed to process import batch";
    return { error: message };
  }
}

/**
 * Resets the authenticated user's trade journal by purging all trades, fills, and imports.
 */
export async function resetAllTradesAction(): Promise<{ success: boolean; error?: string | null }> {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Not authenticated" };
    }

    await clearImports(supabase, user.id);
    for (const table of ["trades", "raw_fills", "imports", "stats_snapshots"]) {
      await supabase.from(table).delete().eq("user_id", user.id).throwOnError();
    }

    revalidatePath("/", "layout");
    return { success: true };
  } catch (err: any) {
    return { success: false, error: "Failed to reset trades" };
  }
}
