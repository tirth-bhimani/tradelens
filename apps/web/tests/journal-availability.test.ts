import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POST as upload } from "@/app/api/trades/upload/route";
import { createClient } from "@/lib/supabase/server";
import { deleteImport, processImportBatch } from "@/lib/trades/actions";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

const user = { id: crypto.randomUUID() };
const file = new File(["date,symbol,trade_type,quantity,price\n2026-10-14,TCS,BUY,1,100"],
  "fills.csv", { type: "text/csv" });

function uploadRequest() {
  const form = new FormData();
  form.set("file", file);
  return new NextRequest("https://journal.example.org/api/trades/upload", { method: "POST", body: form });
}

function signedInClient() {
  const record = { id: crypto.randomUUID(), user_id: user.id, file_name: file.name };
  const bucket = {
    upload: vi.fn().mockResolvedValue({ error: null }),
    download: async () => ({ data: file, error: null }),
    remove: vi.fn().mockResolvedValue({ error: null }),
  };
  const imports = {
    insert: vi.fn((row: typeof record) => {
      Object.assign(record, row);
      return imports;
    }),
    select: vi.fn().mockReturnThis(),
    eq: vi.fn().mockReturnThis(),
    single: async () => ({ data: record, error: null }),
  };
  vi.mocked(createClient).mockResolvedValue({
    auth: { getUser: async () => ({ data: { user }, error: null }) },
    rpc: async () => ({ data: true, error: null }),
    storage: { from: () => bucket },
    from: () => imports,
  } as unknown as Awaited<ReturnType<typeof createClient>>);
  return { bucket, imports, record };
}

beforeEach(() => {
  vi.stubEnv("ANALYTICS_SERVICE_KEY", "a".repeat(32));
  vi.stubEnv("ANALYTICS_SERVICE_URL", "https://analytics.example.org");
  vi.stubGlobal("fetch", async () => Response.json({ detail: "Journal unavailable" }, { status: 503 }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("Journal availability", () => {
  it("rejects uploads before storing a private CSV or inserting a row when the journal is offline", async () => {
    const { bucket, imports } = signedInClient();
    const res = await upload(uploadRequest());
    expect.soft(bucket.upload).not.toHaveBeenCalled();
    expect.soft(imports.insert).not.toHaveBeenCalled();
    expect(res.status).toBe(503);
    expect((await res.json()).error).toMatch(/unavailable/i);
  });

  it("uploads, commits and removes the signed-in user's CSV when the journal is ready", async () => {
    const { bucket, imports, record } = signedInClient();
    vi.stubGlobal("fetch", async (url: URL, options: RequestInit) => {
      if (options.method !== "POST") return new Response(null, { status: 405 });
      if (url.pathname === "/api/v1/trades/ready") return Response.json({ ready: true });
      const body = JSON.parse(String(options.body));
      if (body.user_id !== user.id || body.import_id !== record.id) return new Response(null, { status: 403 });
      if (url.pathname === "/api/v1/trades/commit") {
        return Response.json({
          ...record, broker: "CUSTOM", status: "completed", total_rows: 1,
          imported_rows: 1, skipped_rows: 0, error_report: [],
        });
      }
      if (url.pathname === "/api/v1/trades/remove") return Response.json({ closed: 0 });
      return new Response(null, { status: 404 });
    });
    const res = await upload(uploadRequest());
    expect(res.status).toBe(200);
    const { importId } = await res.json();
    expect(bucket.upload).toHaveBeenCalledOnce();
    expect(imports.insert).toHaveBeenCalledOnce();
    const result = await processImportBatch(importId);
    expect(result.summary).toMatchObject({ import_id: importId, imported_rows: 1 });
    expect((await deleteImport(importId)).success).toBe(true);
    expect(bucket.remove).toHaveBeenCalledWith([`${user.id}/${importId}.csv`]);
  });

  it("reports journal unavailability when committing a previously uploaded file", async () => {
    const { record } = signedInClient();
    const result = await processImportBatch(record.id);
    expect(result.error).toMatch(/unavailable/i);
    expect(result.summary).toBeUndefined();
  });

  it("reports journal unavailability and retains the file when removal fails", async () => {
    const { bucket, record } = signedInClient();
    const result = await deleteImport(record.id);
    expect(result.success).toBe(false);
    expect(bucket.remove).not.toHaveBeenCalled();
    expect(result.error).toMatch(/unavailable/i);
  });
});
