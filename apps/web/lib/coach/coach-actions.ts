"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";
import type {
  CoachInvitation, CoachAccessRecord, StudentRosterItem, CreateInviteInput,
  ConsentAcceptanceResult, CoachNote, CohortAggregateStats, TraderDrillDownData, AssignRuleInput,
} from "./coach-types";
import { isUuid } from "@/lib/security/validation";

interface Connection {
  id: string;
  trader_id: string;
  coach_id: string;
  status: CoachAccessRecord["status"];
  name: string | null;
  email: string | null;
  total_trades: number;
  win_rate: number | null;
  net_pnl: number | null;
  granted_at: string;
  revoked_at: string | null;
}

async function connections(asCoach: boolean): Promise<Connection[]> {
  const { supabase } = await requireUser();
  const { data, error } = await supabase.rpc("coach_connections", { as_coach: asCoach });
  if (error || !Array.isArray(data)) throw new Error("Connections unavailable");
  return data;
}

export async function getCoachRosterAction(): Promise<{ roster: StudentRosterItem[]; error?: string | null }> {
  try {
    const rows = await connections(true);
    const roster = rows.map((c): StudentRosterItem => ({
      id: c.id, trader_id: c.trader_id, trader_name: c.name || "Trader",
      trader_email: c.email || "", status: c.status, granted_at: c.granted_at,
      total_trades: c.total_trades, win_rate: c.win_rate ?? 0, net_pnl: c.net_pnl ?? 0,
      adherence_pct: null, risk_level: "unknown",
    }));
    return { roster, error: null };
  } catch {
    return { roster: [], error: "Unable to load roster." };
  }
}

export async function getCohortStatsAction(): Promise<{ stats: CohortAggregateStats; error?: string | null }> {
  const { roster, error } = await getCoachRosterAction();
  const active = roster.filter(c => c.status === "active");
  const count = active.reduce((n, c) => n + c.total_trades, 0);
  const weighted = active.reduce((n, c) => n + c.win_rate * c.total_trades, 0);
  return { error, stats: {
    total_students: roster.length,
    active_students: active.length,
    cohort_win_rate: count ? Number((weighted / count).toFixed(1)) : 0,
    cohort_net_pnl: active.reduce((n, c) => n + c.net_pnl, 0),
    cohort_adherence_avg: null,
    top_behavioral_leak: "Not assessed",
    risk_distribution: { green: 0, yellow: 0, red: 0, revoked: roster.filter(c => c.status === "revoked").length },
  } };
}

export async function getTraderDrillDownAction(traderId: string): Promise<{ data?: TraderDrillDownData; error?: string }> {
  try {
    if (!isUuid(traderId)) return { error: "Invalid trader." };
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.rpc("coach_trade_history", { trader: traderId });
    if (error || !data) return { error: "Consent missing or revoked." };
    const notes = await supabase.from("coach_notes")
      .select("id,coach_id,trader_id,note,tags,is_private_to_coach,created_at")
      .eq("coach_id", user.id).eq("trader_id", traderId).order("created_at", { ascending: false });
    if (notes.error) return { error: "Unable to load notes." };
    const trades: Array<{
      id: string; symbol: string; is_short: boolean; quantity: number; entry_price: number;
      exit_price: number; net_pnl: number; trade_duration_seconds: number; exit_time: string;
    }> = data.trades;
    let pnl = 0, wins = 0, gain = 0, loss = 0, peak = data.capital, drawdown = 0;
    const equity = trades.map(t => {
      pnl += t.net_pnl;
      if (t.net_pnl > 0) { wins++; gain += t.net_pnl; } else loss -= t.net_pnl;
      const balance = data.capital + pnl;
      peak = Math.max(peak, balance);
      if (peak > 0) drawdown = Math.max(drawdown, (peak - balance) * 100 / peak);
      return { date: t.exit_time.slice(0, 10), pnl: t.net_pnl, cumulative_pnl: pnl };
    });
    return { data: {
      trader_id: traderId, trader_name: data.name || "Trader", trader_email: data.email,
      status: "active", connected_date: data.granted_at,
      metrics: {
        total_trades: trades.length, win_rate: trades.length ? wins * 100 / trades.length : 0,
        net_pnl: pnl, max_drawdown_pct: drawdown, profit_factor: loss ? gain / loss : 0,
        adherence_pct: null,
      },
      equity_curve: equity,
      recent_trades: trades.slice(-20).reverse().map(t => ({
        id: t.id, symbol: t.symbol, side: t.is_short ? "SELL" : "BUY",
        quantity: t.quantity, entry_price: t.entry_price, exit_price: t.exit_price,
        pnl: t.net_pnl, holding_duration: Math.round(t.trade_duration_seconds / 60) + "m", executed_at: t.exit_time,
      })),
      notes: notes.data || [], rules: [], tilt_cascades: [],
    } };
  } catch {
    return { error: "Unable to load trader analytics." };
  }
}

export async function addCoachNoteAction(input: {
  traderId: string; note: string; tags?: string[]; isPrivate?: boolean;
}): Promise<{ success: boolean; note?: CoachNote; error?: string }> {
  try {
    if (typeof input.note !== "string" || !input.note.trim()) return { success: false, error: "Note content cannot be empty." };
    const tags = input.tags ?? [];
    if (!isUuid(input.traderId) || input.note.length > 4000 || !Array.isArray(tags) || tags.length > 12 ||
        tags.some(t => typeof t !== "string" || t.length > 50)) return { success: false, error: "Invalid note." };
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("coach_notes").insert({
      coach_id: user.id, trader_id: input.traderId, note: input.note.trim(),
      tags, is_private_to_coach: input.isPrivate !== false,
    }).select().single();
    if (!data || error) return { success: false, error: "Note not saved. Check consent." };
    revalidatePath("/coach/traders");
    return { success: true, note: data };
  } catch {
    return { success: false, error: "Unable to record coaching note." };
  }
}

export async function assignCoachRuleAction(input: AssignRuleInput): Promise<{ success: boolean; ruleId?: string; error?: string }> {
  try {
    if (!input.ruleName || !input.ruleType) return { success: false, error: "Rule name and type are required." };
    if (!isUuid(input.traderId)) return { success: false, error: "Invalid trader." };
    const { supabase } = await requireUser();
    const { data, error } = await supabase.rpc("suggest_coach_rule", {
      trader: input.traderId, kind: input.ruleType, payload: input.rulePayload, description: input.naturalLanguageText,
    });
    if (error || !data) return { success: false, error: "Suggestion not saved. Check consent." };
    revalidatePath("/rules");
    return { success: true, ruleId: data };
  } catch {
    return { success: false, error: "Unable to suggest rule." };
  }
}

export async function createCoachInviteAction(input: CreateInviteInput = {}): Promise<{ invite?: CoachInvitation; error?: string }> {
  try {
    const { supabase } = await requireUser();
    const { data, error } = await supabase.rpc("create_coach_invite", { days: input.expires_in_days ?? 7 });
    if (error || !data) return { error: "Unable to create invitation. Check your coach permissions." };
    return { invite: data };
  } catch {
    return { error: "Unable to create invitation." };
  }
}

export async function validateInviteTokenAction(token: string): Promise<{ invitation?: CoachInvitation; error?: string }> {
  const invalid = { error: "Invalid or expired invitation." };
  try {
    if (typeof token !== "string" || !(isUuid(token) || /^[A-F0-9]{32}$/.test(token))) return invalid;
    const { supabase } = await requireUser();
    const { data, error } = await supabase.rpc("preview_coach_invite", { token });
    return error || !data ? invalid : { invitation: data };
  } catch {
    return invalid;
  }
}

export async function acceptCoachConsentAction(token: string): Promise<ConsentAcceptanceResult> {
  try {
    if (!isUuid(token)) return { success: false, error: "Invalid invitation." };
    const { supabase } = await requireUser();
    const { data, error } = await supabase.rpc("accept_coach_invite", { token });
    if (error || !data) return { success: false, error: "Invitation unavailable or expired." };
    revalidatePath("/settings/coach");
    return { success: true, coachName: data.coachName };
  } catch {
    return { success: false, error: "Consent could not be recorded." };
  }
}

export async function revokeCoachConsentAction(otherParty: string, asCoach = false): Promise<{ success: boolean; error?: string }> {
  try {
    if (!isUuid(otherParty)) return { success: false, error: "Invalid connection." };
    const { supabase } = await requireUser();
    const { data, error } = await supabase.rpc("revoke_coach_access", { other_party: otherParty, as_coach: asCoach });
    if (error || data !== true) return { success: false, error: "Unable to confirm revocation." };
    revalidatePath("/settings/coach");
    revalidatePath("/coach/traders");
    return { success: true };
  } catch {
    return { success: false, error: "Unable to confirm revocation." };
  }
}

export async function getTraderCoachesAction(): Promise<{ coaches: CoachAccessRecord[]; error?: string | null }> {
  try {
    const rows = await connections(false);
    return { coaches: rows.map(c => ({
      id: c.id, trader_id: c.trader_id, coach_id: c.coach_id,
      coach_name: c.name || "Coach", coach_email: c.email || "", status: c.status,
      granted_at: c.granted_at, revoked_at: c.revoked_at,
      permissions: { read_trades: true, read_analytics: true, suggest_rules: true },
    })), error: null };
  } catch {
    return { coaches: [], error: "Unable to load connections." };
  }
}
