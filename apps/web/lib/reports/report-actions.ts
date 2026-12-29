"use server";

import { revalidatePath } from "next/cache";
import { NotificationPreferences, WeeklyReportSummary } from "./report-types";
import { requireUser } from "@/lib/supabase/server";
import { isUuid } from "@/lib/security/validation";
import { evaluateClientAdherence } from "@/lib/rules/adherence-evaluator";

function toReport(r: any): WeeklyReportSummary {
  return {
      id: r.id,
      user_id: r.user_id,
      week_start_date: r.week_start_date,
      week_end_date: r.week_end_date,
      total_trades: Number(r.total_trades) || 0,
      winning_trades: Number(r.winning_trades) || 0,
      losing_trades: Number(r.losing_trades) || 0,
      breakeven_trades: r.total_trades - r.winning_trades - r.losing_trades,
      win_rate: Number(r.win_rate) || 0,
      gross_pnl: Number(r.gross_pnl) || 0,
      total_charges: Number(r.total_charges) || 0,
      net_pnl: Number(r.net_pnl) || 0,
      best_day_date: r.best_day_date,
      best_day_pnl: Number(r.best_day_pnl) || 0,
      worst_day_date: r.worst_day_date,
      worst_day_pnl: Number(r.worst_day_pnl) || 0,
      adherence_score: Number(r.adherence_score ?? 100),
      rule_violations_count: Number(r.rule_violations_count) || 0,
      top_behavioral_leak: r.top_behavioral_leak,
      top_leak_loss: Number(r.top_leak_loss) || 0,
      focus_item: r.focus_item,
      daily_breakdown: r.metrics_payload?.daily_breakdown || [],
      charges_breakdown: r.metrics_payload?.charges_breakdown || {},
      email_delivery_status: r.email_delivery_status || "pending",
      email_sent_at: r.email_sent_at,
      generated_at: r.created_at,
  };
}

export async function getWeeklyReportsAction(): Promise<{
  reports: WeeklyReportSummary[]; latest: WeeklyReportSummary | null; error?: string | null;
}> {
  try {
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("weekly_reports").select("*")
      .eq("user_id", user.id).order("week_start_date", { ascending: false });
    if (!error && data) {
      const reports = data.map(toReport);
      return { reports, latest: reports[0] ?? null, error: null };
    }
  } catch { /* Fail closed. */ }
  return { reports: [], latest: null, error: "Unable to load reports." };
}

export async function getWeeklyReportByIdAction(id: string): Promise<{ report: WeeklyReportSummary | null; error?: string | null }> {
  try {
    const { supabase, user } = await requireUser();
    if (!isUuid(id)) return { report: null, error: "Report not found" };
    const { data, error } = await supabase.from("weekly_reports").select("*").eq("id", id).eq("user_id", user.id).single();
    if (!error && data) return { report: toReport(data), error: null };
  } catch { /* Fail closed. */ }
  return { report: null, error: "Report not found" };
}

export async function generateWeeklyReportAction(customWeekStart?: string): Promise<{
  success: boolean;
  report?: WeeklyReportSummary;
  error?: string | null;
}> {
  try {
    const { supabase, user } = await requireUser();
    const today = new Date();
    today.setUTCDate(today.getUTCDate() - ((today.getUTCDay() + 6) % 7));
    const weekStart = customWeekStart || today.toISOString().slice(0, 10);
    const start = Date.parse(weekStart);
    if (!Number.isFinite(start) || new Date(start).toISOString().slice(0, 10) !== weekStart) {
      return { success: false, error: "Invalid week." };
    }
    const weekEnd = new Date(start + 6 * 86400000).toISOString().slice(0, 10);
    const { data: trades, error, count } = await supabase.from("trades").select("*", { count: "exact" })
      .eq("user_id", user.id).not("import_id", "is", null)
      .gte("exit_time", weekStart).lt("exit_time", new Date(start + 7 * 86400000).toISOString())
      .order("exit_time");
    if (error || !trades || trades.length !== count) return { success: false, error: "Unable to retrieve complete week." };
    if (!trades.length) return { success: false, error: "No imported trades found for this week." };
    const rules = await supabase.from("rules").select("*").eq("user_id", user.id).eq("is_active", true);
    if (rules.error || !rules.data) return { success: false, error: "Unable to retrieve rules." };
    const adherence = evaluateClientAdherence(trades.map(t => ({ ...t, symbol: t.symbol })), rules.data);
    const adherenceScore = adherence.discipline_score_pct;
    const violations = adherence.total_violating_trades;
    const focusItem = violations ? "Review rule violations for this week." : "Review your trading journal.";
    let bestDayDate = weekStart, worstDayDate = weekEnd, bestDayPnl = 0, worstDayPnl = 0;
    let dailyBreakdown: WeeklyReportSummary["daily_breakdown"] = [];
    const chargesBreakdown = {};
    const totalTrades = trades.length;
    const winCount = trades.filter((t: any) => Number(t.net_pnl) > 0).length;
    const lossCount = trades.filter((t: any) => Number(t.net_pnl) < 0).length;
    const grossPnl = trades.reduce((acc: number, t: any) => acc + (Number(t.gross_pnl) || 0), 0);
    const totalCharges = trades.reduce((acc: number, t: any) => acc + (Number(t.charges) || 0), 0);
    const netPnl = grossPnl - totalCharges;

      const dayMap: Record<string, { gross: number; net: number; charges: number; wins: number; count: number }> = {};
      for (const t of trades) {
        const d = (t.exit_time || "").slice(0, 10) || weekStart;
        if (!dayMap[d]) dayMap[d] = { gross: 0, net: 0, charges: 0, wins: 0, count: 0 };
        dayMap[d].gross += Number(t.gross_pnl) || 0;
        dayMap[d].charges += Number(t.charges) || 0;
        dayMap[d].net += Number(t.net_pnl) || 0;
        dayMap[d].count += 1;
        if (Number(t.net_pnl) > 0) dayMap[d].wins += 1;
      }
      const days = Object.entries(dayMap);
      if (days.length > 0) {
        days.sort((a, b) => b[1].net - a[1].net);
        bestDayDate = days[0][0];
        bestDayPnl = days[0][1].net;
        const worst = days[days.length - 1];
        worstDayDate = worst[0];
        worstDayPnl = worst[1].net;
        dailyBreakdown = Object.entries(dayMap).map(([d, stat]) => ({
          trade_date: d,
          trades_count: stat.count,
          winning_trades: stat.wins,
          losing_trades: stat.count - stat.wins,
          gross_pnl: Math.round(stat.gross * 100) / 100,
          total_charges: Math.round(stat.charges * 100) / 100,
          net_pnl: Math.round(stat.net * 100) / 100,
          win_rate: stat.count > 0 ? Math.round((stat.wins / stat.count) * 10000) / 100 : 0,
        }));
      }
    const winRate = totalTrades > 0 ? Number(((winCount / totalTrades) * 100).toFixed(2)) : 0;

    const generatedReport: WeeklyReportSummary = {
      id: crypto.randomUUID(),
      user_id: user.id,
      week_start_date: weekStart,
      week_end_date: weekEnd,
      total_trades: totalTrades,
      winning_trades: winCount,
      losing_trades: lossCount,
      breakeven_trades: Math.max(0, totalTrades - winCount - lossCount),
      win_rate: winRate,
      gross_pnl: grossPnl,
      total_charges: totalCharges,
      net_pnl: netPnl,
      best_day_date: bestDayDate,
      best_day_pnl: bestDayPnl,
      worst_day_date: worstDayDate,
      worst_day_pnl: worstDayPnl,
      adherence_score: adherenceScore,
      rule_violations_count: violations,
      top_behavioral_leak: null,
      top_leak_loss: 0.0,
      focus_item: focusItem,
      daily_breakdown: dailyBreakdown,
      charges_breakdown: chargesBreakdown,
      email_delivery_status: "skipped",
      generated_at: new Date().toISOString(),
    };

    const { data, error: saveError } = await supabase.from("weekly_reports").upsert(
          {
            user_id: user.id,
            week_start_date: generatedReport.week_start_date,
            week_end_date: generatedReport.week_end_date,
            total_trades: generatedReport.total_trades,
            winning_trades: generatedReport.winning_trades,
            losing_trades: generatedReport.losing_trades,
            win_rate: generatedReport.win_rate,
            gross_pnl: generatedReport.gross_pnl,
            total_charges: generatedReport.total_charges,
            net_pnl: generatedReport.net_pnl,
            best_day_date: generatedReport.best_day_date,
            best_day_pnl: generatedReport.best_day_pnl,
            worst_day_date: generatedReport.worst_day_date,
            worst_day_pnl: generatedReport.worst_day_pnl,
            adherence_score: generatedReport.adherence_score,
            rule_violations_count: generatedReport.rule_violations_count,
            top_behavioral_leak: generatedReport.top_behavioral_leak,
            top_leak_loss: generatedReport.top_leak_loss,
            focus_item: generatedReport.focus_item,
            metrics_payload: {
              daily_breakdown: generatedReport.daily_breakdown,
              charges_breakdown: generatedReport.charges_breakdown,
            },
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,week_start_date" }
    ).select().single();


    if (saveError || !data) return { success: false, error: "Report not saved." };
    revalidatePath("/reports");
    return { success: true, report: toReport(data) };
  } catch {
    return { success: false, error: "Unable to generate report." };
  }
}

export async function getNotificationPreferencesAction(): Promise<{ preferences: NotificationPreferences; error?: string | null }> {
  try {
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("profiles").select("weekly_email_enabled,email_notifications_email,email")
      .eq("id", user.id).single();
    if (data && !error) return { preferences: {
      weekly_email_enabled: data.weekly_email_enabled, email_notifications_email: data.email,
    }, error: null };
  } catch { /* Return no personal data on failure. */ }
  return { preferences: { weekly_email_enabled: false, email_notifications_email: null }, error: "Unable to retrieve preferences." };
}

export async function updateNotificationPreferencesAction(updates: Partial<NotificationPreferences>): Promise<{
  success: boolean; preferences?: NotificationPreferences; error?: string;
}> {
  try {
    const { supabase, user } = await requireUser();
    const { weekly_email_enabled, email_notifications_email } = updates;
    if ((weekly_email_enabled !== undefined && typeof weekly_email_enabled !== "boolean") ||
        (email_notifications_email != null && email_notifications_email !== user.email)) {
      return { success: false, error: "Use your verified account email." };
    }
    const { data, error } = await supabase.from("profiles").update({ weekly_email_enabled, email_notifications_email })
      .eq("id", user.id).select("weekly_email_enabled,email_notifications_email").single();
    if (error || !data) return { success: false, error: "Preferences not saved." };
    revalidatePath("/settings/notifications");
    return { success: true, preferences: data };
  } catch {
    return { success: false, error: "Unable to update preferences." };
  }
}
