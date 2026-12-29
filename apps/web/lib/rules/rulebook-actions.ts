"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/supabase/server";
import { isUuid, validRule } from "@/lib/security/validation";
import type { SavedRule, SaveRuleInput } from "./adherence-types";

function refreshRules() {
  for (const path of ["/rules", "/rule-lab", "/dashboard"]) revalidatePath(path);
}

export async function getUserRules(): Promise<{ rules: SavedRule[]; error?: string | null }> {
  try {
    const { supabase, user } = await requireUser();
    const { data, error } = await supabase.from("rules").select("*")
      .eq("user_id", user.id).order("created_at", { ascending: false });
    if (!error && data) return { rules: data, error: null };
  } catch { /* No offline copies of user data. */ }
  return { rules: [], error: "Unable to load rules." };
}

export async function saveRuleAction(input: SaveRuleInput): Promise<{
  success: boolean; rule?: SavedRule; error?: string;
}> {
  try {
    const { supabase, user } = await requireUser();
    const payload = input.rule_payload;
    if (!payload || !validRule({ rule_type: input.rule_type, ...payload }) ||
        (payload.rule_type && payload.rule_type !== input.rule_type) ||
        JSON.stringify(payload).length > 8192 || (input.natural_language_text?.length ?? 0) > 2000) {
      return { success: false, error: "Invalid rule." };
    }
    const { data, error } = await supabase.from("rules").insert({
      user_id: user.id, rule_type: input.rule_type, rule_payload: payload,
      natural_language_text: input.natural_language_text || input.rule_type,
      is_active: input.is_active ?? true,
    }).select().single();
    if (error || !data) return { success: false, error: "Rule not saved." };
    refreshRules();
    return { success: true, rule: data };
  } catch {
    return { success: false, error: "Unable to save rule." };
  }
}

async function changeRule(ruleId: string, active: boolean | null): Promise<{ success: boolean; error?: string }> {
  try {
    const { supabase, user } = await requireUser();
    if (!isUuid(ruleId)) return { success: false, error: "Invalid rule." };
    const table = supabase.from("rules");
    const mutation = active === null ? table.delete() : table.update({
      is_active: active, updated_at: new Date().toISOString(),
      ...(active ? { coach_recommendation_status: "active" } : {}),
    });
    const { data, error } = await mutation.eq("id", ruleId).eq("user_id", user.id).select("id").single();
    if (error || !data) return { success: false, error: "Rule not changed." };
    refreshRules();
    return { success: true };
  } catch {
    return { success: false, error: "Unable to change rule." };
  }
}

export async function toggleRuleActiveAction(ruleId: string, isActive: boolean) {
  if (typeof isActive !== "boolean") return { success: false, error: "Invalid status." };
  return changeRule(ruleId, isActive);
}

export async function deleteRuleAction(ruleId: string) {
  return changeRule(ruleId, null);
}
