import { NextResponse } from "next/server";
import { translateRuleWithAi } from "@/lib/rules/ai-translator";
import { ruleRequest, bodyError } from "@/lib/security/request";

export async function POST(req: Request) {
  try {
    const input = await ruleRequest(req, 16384, "ai");
    if (input instanceof Response) return input;
    const prompt = input.body?.prompt;
    if (typeof prompt !== "string" || !prompt.trim() || prompt.length > 2000) throw new SyntaxError();
    return NextResponse.json(await translateRuleWithAi(prompt, input.capital));
  } catch (error) {
    return bodyError(error);
  }
}
