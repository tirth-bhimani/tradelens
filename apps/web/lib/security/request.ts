import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { consumeRequest } from "./rate-limiter";

export async function readBody(request: Request, limit: number) {
  const reader = request.body?.getReader();
  if (!reader) throw new SyntaxError();
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (Number(request.headers.get("content-length")) > limit) throw new RangeError();
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      void reader.cancel().catch(() => {});
      throw new RangeError();
    }
    chunks.push(value);
  }
  return new Response(new Uint8Array(Buffer.concat(chunks)), {
    headers: { "Content-Type": request.headers.get("content-type") || "" },
  });
}

export function bodyError(error: unknown) {
  const large = error instanceof RangeError;
  return NextResponse.json({ error: large ? "Request too large" : "Invalid request" }, { status: large ? 413 : 400 });
}

export async function ruleRequest(req: Request, limit: number, operation: "ai" | "replay") {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!await consumeRequest(supabase, operation)) return NextResponse.json({ error: "Try again later" }, { status: 429 });
  if (req.headers.get("content-type")?.split(";")[0] !== "application/json") {
    return NextResponse.json({ error: "Expected JSON" }, { status: 415 });
  }
  const body = await (await readBody(req, limit)).json();
  const capital = body?.starting_capital ?? 100000;
  if (!Number.isFinite(capital) || capital <= 0 || capital > 1e12) throw new SyntaxError();
  return { body, capital };
}
