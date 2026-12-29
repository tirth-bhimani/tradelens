import { consumeRequest } from "@/lib/security/rate-limiter";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { generateUserExportZip } from "@/lib/privacy/export-generator";

export const dynamic = "force-dynamic";

/**
 * GET /api/user/export
 * Generates and streams a downloadable ZIP containing sanitized CSVs
 * of all user trading records and manifest per DPDP Act 2023 Sec 11 & 12.
 */
export async function GET(req: NextRequest) {
  const site = req.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") {
    return NextResponse.json({ error: "Open exports from your data settings." }, { status: 403 });
  }
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = user.id;

    if (!await consumeRequest(supabase, "export")) {
      return NextResponse.json({ error: "Export limit reached." }, { status: 429 });
    }

    // PostgREST caps individual responses. Read stable pages and never ship a truncated ZIP.
    let bytes = 0;
    async function dataset(table: string, sort: string, ascending = true) {
      const rows: Record<string, unknown>[] = [];
      let expected: number | null = null;
      while (true) {
        const { data, error, count } = await supabase.from(table).select("*", { count: "exact" })
          .eq("user_id", userId).order(sort, { ascending }).order("id").range(rows.length, rows.length + 499);
        if (error || !data || count == null || (expected != null && expected !== count)) throw new Error();
        expected = count;
        bytes += Buffer.byteLength(JSON.stringify(data));
        if (bytes > 32 * 1024 * 1024 || count > 50000) throw new Error();
        rows.push(...data);
        if (rows.length === count) return rows;
        if (!data.length || rows.length > count) throw new Error();
      }
    }
    const rawFills = await dataset("raw_fills", "fill_time");
    const trades = await dataset("trades", "entry_time");
    const rules = await dataset("rules", "created_at");
    const weeklyReports = await dataset("weekly_reports", "week_start_date", false);

    // Compile into sanitized ZIP archive
    const zipBuffer = generateUserExportZip({
      userId,
      userEmail: user.email || "",
      rawFills,
      trades,
      rules,
      weeklyReports,
    });

    const now = new Date();
    const dateStamp = now.toISOString().replace(/-/g, "").replace(/:/g, "").replace("T", "").slice(0, 15);
    const filename = `tradelens_data_export_${dateStamp}.zip`;

    return new NextResponse(new Uint8Array(zipBuffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store, no-cache, must-revalidate",
      },
    });
  } catch (err) {
    const message = "Failed to generate export archive";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
