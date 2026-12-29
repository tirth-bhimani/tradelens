import { describe, it, expect, vi, beforeEach } from "vitest";
import {
  getCoachRosterAction, getCohortStatsAction, getTraderDrillDownAction, addCoachNoteAction,
  assignCoachRuleAction, acceptCoachConsentAction, revokeCoachConsentAction, validateInviteTokenAction,
} from "@/lib/coach/coach-actions";
import { requireUser } from "@/lib/supabase/server";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ requireUser: vi.fn() }));
const rpc = vi.fn();
const id = crypto.randomUUID();
const coach = crypto.randomUUID();
const note = { id: "note", coach_id: coach, trader_id: id, note: "private" };
const table = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(),
  insert: vi.fn().mockReturnThis(), single: vi.fn().mockResolvedValue({ data: note }),
  order: vi.fn().mockResolvedValue({ data: [note] }),
};

beforeEach(() => {
  rpc.mockReset();
  vi.mocked(requireUser).mockResolvedValue({ user: { id: coach }, supabase: { rpc, from: () => table } } as any);
});

describe("Coach data boundaries", () => {
  it("calculates cohort metrics only from active connections", async () => {
    rpc.mockResolvedValue({ data: [
      { total_trades: 10, net_pnl: 500, win_rate: 50, status: "active" },
      { total_trades: 10, net_pnl: 900, win_rate: 40, status: "revoked" },
    ] });
    const { stats } = await getCohortStatsAction();
    expect(stats.cohort_net_pnl).toBe(500);
    expect(stats.cohort_win_rate).toBe(50);
    expect(stats.risk_distribution.revoked).toBe(1);
  });

  it("reads only authorized trade history and current coach notes", async () => {
    rpc.mockResolvedValue({ data: { capital: 1000, trades: [
      { net_pnl: -200, exit_time: "2026-01-02" }, { net_pnl: 500, exit_time: "2026-01-03" },
    ] } });
    const { data } = await getTraderDrillDownAction(id);
    expect(data?.metrics.max_drawdown_pct).toBe(20);
    expect(data?.metrics.net_pnl).toBe(300);
    expect(data?.notes).toEqual([note]);
    expect(table.eq).toHaveBeenCalledWith("coach_id", coach);
    expect(table.eq).toHaveBeenCalledWith("trader_id", id);
    rpc.mockResolvedValue({ data: null });
    expect((await getTraderDrillDownAction(id)).data).toBeUndefined();
  });

  it("does not return a sample roster on auth failure", async () => {
    vi.mocked(requireUser).mockRejectedValueOnce(new Error("private"));
    expect((await getCoachRosterAction()).roster).toEqual([]);
  });

  it("requires a successful single-use RPC for consent", async () => {
    rpc.mockResolvedValueOnce({ data: { invite_token: id } }).mockResolvedValueOnce({ data: { coachName: "Alex" } });
    expect((await validateInviteTokenAction(id)).invitation?.invite_token).toBe(id);
    expect((await acceptCoachConsentAction(id)).success).toBe(true);
    expect(rpc).toHaveBeenCalledWith("accept_coach_invite", { token: id });
    rpc.mockResolvedValue({ error: { message: "expired" } });
    expect((await acceptCoachConsentAction(id)).success).toBe(false);
  });

  it("requires the database to confirm revocation", async () => {
    rpc.mockResolvedValueOnce({ data: false }).mockResolvedValueOnce({ data: true });
    expect((await revokeCoachConsentAction(id)).success).toBe(false);
    expect((await revokeCoachConsentAction(id)).success).toBe(true);
  });

  it("defaults notes to private", async () => {
    expect((await addCoachNoteAction({ traderId: id, note: "private" })).success).toBe(true);
    expect(table.insert).toHaveBeenCalledWith(expect.objectContaining({ coach_id: coach, is_private_to_coach: true }));
  });

  it("never retains a note when the database denies a write", async () => {
    table.single.mockResolvedValueOnce({ error: { message: "denied" } });
    expect((await addCoachNoteAction({ traderId: id, note: "private" })).success).toBe(false);
  });

  it("rejects empty coaching notes", async () => {
    expect((await addCoachNoteAction({ traderId: id, note: " " })).success).toBe(false);
  });

  it("requires database approval for rule suggestions", async () => {
    const input = { traderId: id, ruleName: "Limit", ruleType: "DAILY_LOSS_LIMIT", rulePayload: {}, naturalLanguageText: "Limit" };
    rpc.mockResolvedValueOnce({ data: id }).mockResolvedValueOnce({ error: {} });
    expect((await assignCoachRuleAction(input)).ruleId).toBe(id);
    expect((await assignCoachRuleAction(input)).success).toBe(false);
    expect((await assignCoachRuleAction({ ...input, ruleName: "" })).success).toBe(false);
  });
});
