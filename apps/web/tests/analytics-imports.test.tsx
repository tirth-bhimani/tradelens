import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import TiltPage from "@/app/(dashboard)/tilt-autopsy/page";
import ReportsPage from "@/app/(dashboard)/reports/page";
import { detectTiltCascades } from "@/lib/tilt/detector";

const state = vi.hoisted(() => ({
  trades: [] as (typeof trade)[], imports: [] as object[], error: null as string | null,
}));
vi.mock("@/lib/trades/actions", () => ({
  getUserTradesAction: async () => ({ trades: state.trades, isFromDb: !state.error, error: state.error }),
  getRecentImports: async () => ({ imports: state.imports, error: state.error }),
}));
vi.mock("@/lib/reports/report-actions", () => ({
  getWeeklyReportsAction: async () => ({ reports: [], latest: null, error: state.error }),
}));
vi.mock("@/lib/supabase/server", () => ({
  requireUser: async () => ({ user: { id: "trader" }, supabase: { from: () => ({
    select() { return this; }, eq() { return this; }, not() { return this; }, order() { return this; },
    limit: async () => ({ data: state.trades.map(t => ({ exit_time: t.exitTime })), error: state.error }),
  }) } }),
}));
const trade = { id: "a", symbol: "TCS", entryTime: "2025-02-02T09:00:00Z", exitTime: "2025-02-02T09:10:00Z",
  netPnl: -2000, entryPrice: 200, exitPrice: 180, quantity: 100 };
const next = { ...trade, id: "b", entryTime: "2025-02-02T09:15:00Z", exitTime: "2025-02-02T09:20:00Z" };
beforeEach(() => {
  state.trades = [trade, next];
  state.imports = [{ status: "completed" }];
  state.error = null;
});

it("detects a rapid re-entry using the journal's mapped fields", () => {
  const { cascades } = detectTiltCascades(state.trades);
  expect(cascades).toHaveLength(1);
  expect(cascades[0].trigger_loss_inr).toBe(2000);
  expect(cascades[0].trades[1].minutes_since_previous).toBe(5);
  expect(cascades[0].trades[0].entry_price).toBe(200);
});
it("reports a clean analysis without asking for another upload", async () => {
  state.trades = [trade, { ...next, entryTime: "2025-02-02T10:00:00Z" }];
  const html = renderToStaticMarkup(await TiltPage());
  expect(html).toContain("2 closed trades");
  expect(html).not.toContain("Import Tradebook");
});
it("offers the first report for the latest historical trading week", async () => {
  const html = renderToStaticMarkup(await ReportsPage());
  expect(html).toContain("Generate Report");
  expect(html).toContain("2025-01-27");
  expect(html).not.toContain("Import Tradebook");
});
it.each([TiltPage, ReportsPage])("distinguishes open fills, empty history and errors", async (page) => {
  state.trades = [];
  expect(renderToStaticMarkup(await page())).toContain("No closed trades");
  state.imports = [];
  expect(renderToStaticMarkup(await page())).toContain("Import Tradebook");
  state.error = "Unable to load records.";
  const html = renderToStaticMarkup(await page());
  expect(html).toContain("Unable to load");
  expect(html).not.toContain("Import Tradebook");
});
