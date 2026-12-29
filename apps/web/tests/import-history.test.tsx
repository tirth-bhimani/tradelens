import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ImportHistoryTable } from "@/components/trades/import-history-table";
import type { ImportRecord } from "@/lib/trades/types";

vi.mock("@/lib/trades/actions", () => ({}));

const record: ImportRecord = {
  id: crypto.randomUUID(), user_id: crypto.randomUUID(), file_name: "pending.csv",
  created_at: "2026-10-14T10:30:00Z", status: "uploaded", broker: "UNKNOWN",
  total_rows: 0, imported_rows: 0, skipped_rows: 0, error_report: [],
};

describe("Upload history", () => {
  it("lets the user resume a stored CSV instead of showing an incorrect completion summary", () => {
    const html = renderToStaticMarkup(<ImportHistoryTable imports={[record]} />);
    expect(html).toContain("Retry import");
    expect(html).not.toContain("Summary");
  });

  it("only offers summaries for finished imports", () => {
    const html = renderToStaticMarkup(<ImportHistoryTable imports={[{ ...record, status: "completed" }]} />);
    expect(html).toContain("Summary");
    expect(html).not.toContain("Retry import");
  });
});
