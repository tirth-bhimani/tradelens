import { NextResponse } from "next/server";
import { simulateRuleReplay } from "@/lib/rules/replay-engine";
import { ruleRequest, bodyError } from "@/lib/security/request";
import { validRule } from "@/lib/security/validation";


export async function POST(req: Request) {
  try {
    const input = await ruleRequest(req, 4 * 1024 * 1024, "replay");
    if (input instanceof Response) return input;
    const { trades, rule } = input.body;
    if (!validRule(rule) || !Array.isArray(trades) || !trades.length || trades.length > 10000 ||
        trades.some(t => typeof t?.symbol !== "string" || t.symbol.length > 100 ||
          !Number.isFinite(Date.parse(t.entryTime ?? t.entry_time)) ||
          !Number.isFinite(Date.parse(t.exitTime ?? t.exit_time)) ||
          !Number.isFinite(Number(t.netPnl ?? t.net_pnl)))) throw new SyntaxError();
    return NextResponse.json(simulateRuleReplay(rule, trades, input.capital));
  } catch (error) {
    return bodyError(error);
  }
}
