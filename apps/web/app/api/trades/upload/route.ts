import { consumeRequest } from "@/lib/security/rate-limiter";
import { bodyError, readBody } from "@/lib/security/request";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { sanitizeCsvContent, validateCsvFileMeta } from "@/lib/trades/csv-sanitizer";
import { JOURNAL_UNAVAILABLE, journalReady } from "@/lib/trades/journal";

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "Unauthorized. Please log in before uploading tradebooks." },
        { status: 401 }
      );
    }

    if (!await consumeRequest(supabase, "upload")) {
      return NextResponse.json({ error: "Upload limit reached" }, { status: 429 });
    }
    let formData;
    try {
      formData = await (await readBody(req, 26 * 1024 * 1024)).formData();
    } catch (error) {
      return bodyError(error);
    }
    const file = formData.get("file") as File | null;

    if (!(file instanceof File) || file.name.length > 255 || /[\\/\r\n]/.test(file.name)) {
      return NextResponse.json(
        { error: "No file was provided in the upload request." },
        { status: 400 }
      );
    }

    // 1. Validate file metadata (extension, size <= 25MB)
    const validation = validateCsvFileMeta({
      name: file.name,
      size: file.size,
      type: file.type,
    });

    if (!validation.valid) {
      const status = file.size > 25 * 1024 * 1024 ? 413 : 400;
      return NextResponse.json({ error: validation.error }, { status });
    }

    // 2. Read and sanitize against CSV Formula Injection (CWE-1236)
    const rawText = await file.text();
    if (rawText.includes("\0") || rawText.includes("\uFFFD") || !rawText.includes(",")) {
      return NextResponse.json({ error: "Expected a UTF-8 comma-separated file." }, { status: 400 });
    }
    // Avoid leaving an unprocessable CSV and an "uploaded" row during a worker outage.
    if (!await journalReady()) {
      return NextResponse.json({ error: JOURNAL_UNAVAILABLE }, { status: 503 });
    }
    const { sanitized, flaggedCount } = sanitizeCsvContent(rawText);

    const importId = crypto.randomUUID();
    const storagePath = `${user.id}/${importId}.csv`;

    // 3. Upload sanitized CSV buffer to private Supabase Storage bucket
    const fileBuffer = Buffer.from(sanitized, "utf-8");
    const { error: storageError } = await supabase.storage
      .from("trade-imports")
      .upload(storagePath, fileBuffer, {
        contentType: "text/csv",
        upsert: false,
      });

    if (storageError) {
      return NextResponse.json({ error: "Could not store file." }, { status: 503 });
    }

    // 4. Record entry in public.imports table
    const errorReport =
      flaggedCount > 0
        ? [
            {
              warning: `Sanitized ${flaggedCount} suspicious formula cell${
                flaggedCount > 1 ? "s" : ""
              } to prevent spreadsheet injection.`,
            },
          ]
        : [];

    const { data: importRecord, error: dbError } = await supabase
      .from("imports")
      .insert({
        id: importId,
        user_id: user.id,
        broker: "UNKNOWN",
        file_name: file.name,
        status: "uploaded",
        total_rows: 0,
        imported_rows: 0,
        skipped_rows: 0,
        error_report: errorReport,
      })
      .select()
      .single();

    if (dbError || !importRecord) {
      await supabase.storage.from("trade-imports").remove([storagePath]);
      return NextResponse.json(
        { error: "Failed to record trade import. Please try again later." },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      importId: importRecord?.id || importId,
      fileName: file.name,
      flaggedFormulas: flaggedCount,
      status: "uploaded",
      fileSizeBytes: file.size,
      uploadedAt: importRecord?.created_at || new Date().toISOString(),
    });
  } catch (err) {
    return NextResponse.json(
      { error: "An error occurred while processing the upload. Please try again." },
      { status: 500 }
    );
  }
}
