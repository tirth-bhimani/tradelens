import { describe, it, expect, beforeEach, vi } from "vitest";
import {
  getWeeklyReportsAction, getWeeklyReportByIdAction, generateWeeklyReportAction,
  getNotificationPreferencesAction, updateNotificationPreferencesAction,
} from "@/lib/reports/report-actions";
import { requireUser } from "@/lib/supabase/server";
import { POST } from "@/app/api/reports/cron/route";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("@/lib/supabase/server", () => ({ requireUser: vi.fn() }));
const user = { id: crypto.randomUUID(), email: "user@example.org" };
const row = { id: crypto.randomUUID(), net_pnl: 900, gross_pnl: 1000, total_charges: 100, adherence_score: 0 };
const query = {
  select: vi.fn().mockReturnThis(), eq: vi.fn().mockReturnThis(), not: vi.fn().mockReturnThis(),
  gte: vi.fn().mockReturnThis(), lt: vi.fn().mockReturnThis(), update: vi.fn().mockReturnThis(),
  upsert: vi.fn().mockReturnThis(), single: vi.fn(), order: vi.fn(), data: [],
};

beforeEach(() => {
  vi.mocked(requireUser).mockResolvedValue({ user, supabase: { from: () => query } } as any);
});

describe("Report isolation", () => {
  it("loads reports in order with zero adherence preserved", async () => {
    query.order.mockResolvedValueOnce({ data: [row] });
    const { latest } = await getWeeklyReportsAction();
    expect(query.order).toHaveBeenCalledWith("week_start_date", { ascending: false });
    expect(latest?.adherence_score).toBe(0);
    expect(latest?.net_pnl).toBe(900);
  });

  it("scopes report retrieval to the signed-in user", async () => {
    query.single.mockResolvedValueOnce({ data: row });
    expect((await getWeeklyReportByIdAction(row.id)).report?.id).toBe(row.id);
    expect(query.eq).toHaveBeenCalledWith("user_id", user.id);
  });

  it("does not expose cached financial or contact data if auth fails", async () => {
    vi.mocked(requireUser).mockRejectedValue(new Error("private details"));
    expect((await getWeeklyReportsAction()).reports).toEqual([]);
    expect((await getWeeklyReportByIdAction(row.id)).report).toBeNull();
    expect((await getNotificationPreferencesAction()).preferences.email_notifications_email).toBeNull();
    expect((await generateWeeklyReportAction()).success).toBe(false);
  });

  it("limits generation to the requested week and never claims email delivery", async () => {
    query.order.mockResolvedValueOnce({ data: [{ exit_time: "2026-10-20", charges: 100, gross_pnl: 1000, net_pnl: 900 }], count: 1 });
    query.single.mockResolvedValueOnce({ data: row });
    expect((await generateWeeklyReportAction("2026-10-19")).success).toBe(true);
    expect(query.gte).toHaveBeenCalledWith("exit_time", "2026-10-19");
    expect(query.lt).toHaveBeenCalledWith("exit_time", "2026-10-26T00:00:00.000Z");
    expect(query.upsert).toHaveBeenCalledWith(expect.objectContaining({ net_pnl: 900 }), expect.anything());
    expect(query.upsert.mock.calls[0][0]).not.toHaveProperty("email_delivery_status");
  });

  it("rejects unverified notification destinations", async () => {
    expect((await updateNotificationPreferencesAction({ email_notifications_email: "other@example.org" })).success).toBe(false);
    query.single.mockResolvedValueOnce({ data: { weekly_email_enabled: false } });
    expect((await updateNotificationPreferencesAction({ weekly_email_enabled: false })).success).toBe(true);
  });
});

describe("Cron", () => {
  const request = (secret: string) => new Request("https://example.org", { headers: { authorization: "Bearer " + secret } });
  it("rejects missing configuration and the previous default", async () => {
    vi.stubEnv("CRON_SECRET", undefined);
    expect((await POST(request("tradelens-cron-secret-dev"))).status).toBe(401);
  });
  it("reports an unavailable scheduler honestly", async () => {
    vi.stubEnv("CRON_SECRET", "a".repeat(32));
    vi.stubEnv("ANALYTICS_SERVICE_KEY", "");
    expect((await POST(request("a".repeat(32)))).status).toBe(503);
    vi.unstubAllEnvs();
  });
});
