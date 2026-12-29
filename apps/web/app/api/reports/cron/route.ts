import { analyticsRequest } from "@/lib/security/analytics";
import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";

export async function POST(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = Buffer.from(req.headers.get("authorization") || "");
  const expected = Buffer.from("Bearer " + secret);
  if (!secret || secret.length < 32 || auth.length !== expected.length || !timingSafeEqual(auth, expected)) {
    return NextResponse.json({ error: "Unauthorized cron trigger." }, { status: 401 });
  }
  try {
    const response = await analyticsRequest("/api/v1/reports/weekly/batch-cron", {}, 120000, secret);
    if (response.ok) {
      const { processed, sent, skipped, failed } = await response.json();
      return NextResponse.json({ processed, sent, skipped, failed }, { status: failed ? 502 : 200 });
    }
  } catch {
    // Do not forward provider details or credentials to the scheduler.
  }
  return NextResponse.json({ error: "Report worker unavailable" }, { status: 503 });
}

export const GET = POST;
