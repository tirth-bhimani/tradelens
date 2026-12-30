import { isIP } from "node:net";
import { NextRequest, NextResponse } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { authRateLimiter } from "@/lib/security/rate-limiter";
import { getAppOrigin } from "@/lib/config/app-origin";

const privateHeaders = { "Cache-Control": "private, no-store" };

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const prod = process.env.NODE_ENV === "production";
  const origin = getAppOrigin() || (prod ? "" : request.nextUrl.origin);
  if (!origin || (prod && !origin.startsWith("https://"))) {
    return new NextResponse("Invalid site configuration", { status: 503, headers: privateHeaders });
  }
  const write = !["GET", "HEAD", "OPTIONS"].includes(request.method);
  if (write && path !== "/api/reports/cron" && request.headers.get("origin") !== new URL(origin).origin) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403, headers: privateHeaders });
  }
  if (write && ["/login", "/signup"].includes(path)) {
    // Only trust a header explicitly overwritten by the deployment's ingress.
    const header = process.env.TRUSTED_CLIENT_IP_HEADER;
    const ip = header && request.headers.get(header);
    if (ip && isIP(ip) && !authRateLimiter.check(ip).allowed) {
      return NextResponse.json({ error: "Try later" }, { status: 429, headers: privateHeaders });
    }
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = [
    "default-src 'self'", "base-uri 'none'", "frame-ancestors 'none'", "object-src 'none'",
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + (prod ? "" : " 'unsafe-eval'"),
    "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
    "connect-src 'self'" + (prod ? "" : " ws: wss:"),
    "form-action 'self' https://accounts.google.com " + new URL(process.env.NEXT_PUBLIC_SUPABASE_URL || "http://localhost:54321").origin,
  ].join("; ");
  request.headers.set("x-nonce", nonce);
  request.headers.set("Content-Security-Policy", policy);
  const response = await updateSession(request, origin);
  response.headers.set("Content-Security-Policy", policy);
  response.headers.set("Cache-Control", "private, no-store");
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|brand/|.*\\.(?:svg|png|jpg|jpeg|gif|webp|css|js|woff|woff2)$).*)"],
};
