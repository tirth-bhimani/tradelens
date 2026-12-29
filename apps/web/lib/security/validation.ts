import { CATALOG_RULE_DEFINITIONS } from "@/lib/rules/types";

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value);
}

export function validRule(value: unknown, nested = false): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const rule = value as Record<string, unknown>;
  if (!CATALOG_RULE_DEFINITIONS.some(r => r.type === rule.rule_type)) return false;
  if (rule.rule_type === "COMPOSITE_RULE") {
    return !nested && Array.isArray(rule.subrules) && rule.subrules.length >= 2 &&
      rule.subrules.length <= 8 && rule.subrules.every(r => validRule(r, true));
  }
  return Object.values(rule).every(v => v == null || typeof v === "boolean" ||
    (typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1e12) ||
    (typeof v === "string" && v.length <= 128) ||
    (Array.isArray(v) && v.length <= 50 && v.every(x => typeof x === "string" && x.length <= 80)));
}
