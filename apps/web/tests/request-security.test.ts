import { sessionCookie, supabaseConfig } from "@/lib/supabase/config";
import { GET as download } from "@/app/api/user/export/route";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST as translate } from "@/app/api/rules/translate/route";
import { POST as replay } from "@/app/api/rules/replay/route";
import { POST as upload } from "@/app/api/trades/upload/route";
import { createClient } from "@/lib/supabase/server";
import { safeDestination } from "@/lib/auth/redirect";
import { isProtectedRoute } from "@/lib/supabase/middleware";
import { readBody } from "@/lib/security/request";
import { proxy } from "@/proxy";
import { getAppOrigin } from "@/lib/config/app-origin";

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));
const site = "https://journal.example.org";
const request = (body: unknown = {}) => new NextRequest(site + "/api/rules/translate", {
  method: "POST", headers: { "content-type": "application/json", origin: site },
  body: JSON.stringify(body),
});

function session(user: object | null) {
  vi.mocked(createClient).mockResolvedValue({
    rpc: async () => ({ data: true }),
    auth: { getUser: async () => ({ data: { user } }) },
  } as any);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("HTTP boundaries", () => {
  it("uses Render's public URL when the app URL override is unset", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://tradelens-preview.onrender.com/");
    expect(getAppOrigin()).toBe("https://tradelens-preview.onrender.com");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://journal.example.org");
    expect(getAppOrigin()).toBe("https://journal.example.org");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://localhost:3000");
    expect(getAppOrigin()).toBeNull();
  });

  it("keeps privileged keys out of public Supabase configuration", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    const key = (role: string) => "header." + Buffer.from(JSON.stringify({ role })).toString("base64url") + ".signature";
    for (const secret of ["sb_secret_example", key("service_role"), key("authenticated")]) {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", secret);
      expect(supabaseConfig).toThrow("Invalid Supabase configuration");
    }
    for (const pub of [key("anon"), "sb_publishable_example"]) {
      vi.stubEnv("NEXT_PUBLIC_SUPABASE_ANON_KEY", pub);
      expect(supabaseConfig().supabaseAnonKey).toBe(pub);
    }
  });

  it.each(["cross-site", "same-site", "same-origin", "none"])("checks %s export initiators", async siteType => {
    session(null);
    const res = await download(new NextRequest(site + "/api/user/export", {
      headers: { "sec-fetch-site": siteType },
    }));
    expect(res.status).toBe(["same-origin", "none"].includes(siteType) ? 401 : 403);
  });

  it.each(["/settings/data", "/coach/consent", "/rules", "/reports", "/tilt-autopsy", "/insights"])(
    "protects %s", path => expect(isProtectedRoute(path)).toBe(true)
  );

  it("rejects foreign origins on writes and pins redirects", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", site);
    const forged = request();
    forged.headers.set("origin", "https://other.example.org");
    const denied = await proxy(forged);
    expect(denied.status).toBe(403);
    expect(denied.headers.get("Cache-Control")).toContain("no-store");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
    vi.stubEnv("RENDER_EXTERNAL_URL", site);
    vi.stubEnv("NODE_ENV", "production");
    expect((await proxy(forged)).status).toBe(403);
    const redirected = await proxy(new NextRequest("http://localhost:3000/coach/consent?token=abc"));
    const url = new URL(redirected.headers.get("location")!);
    expect(url.origin).toBe(site);
    expect(url.searchParams.get("redirectTo")).toBe("/coach/consent?token=abc");
    expect(redirected.headers.get("Cache-Control")).toContain("no-store");
    expect(redirected.headers.get("Content-Security-Policy")).toContain("nonce-");
  });

  it.each(["//example.com", "/\\other", "/\n/other", "/path/..//other", "https://example.com"])(
    "rejects external or ambiguous redirects", value => expect(safeDestination(value)).toBe("/dashboard")
  );

  it("denies unauthenticated requests before reading the body", async () => {
    session(null);
    for (const handler of [replay, translate, upload]) {
      const req = request();
      expect((await handler(req)).status).toBe(401);
      expect(req.bodyUsed).toBe(false);
    }
  });

  it("enforces body limits even when no content length is supplied", async () => {
    const req = request({ prompt: "long" });
    expect(req.headers.has("content-length")).toBe(false);
    await expect(readBody(req, 4)).rejects.toThrow(RangeError);
  });

  it("honors database quotas across workers", async () => {
    vi.mocked(createClient).mockResolvedValue({
      rpc: async () => ({ data: false }),
      auth: { getUser: async () => ({ data: { user: { id: crypto.randomUUID() } } }) },
    } as any);
    expect((await translate(request())).status).toBe(429);
  });

  it("rejects oversized and invalid inputs before computation", async () => {
    session({ id: crypto.randomUUID() });
    expect((await translate(request({ prompt: "a".repeat(17000) }))).status).toBe(413);
    expect((await translate(request({ prompt: "   " }))).status).toBe(400);
    expect((await replay(request({ rule: {}, trades: [{}] }))).status).toBe(400);
    expect((await upload(request())).status).toBe(400);
  });

  it("does not claim a successful upload when storage refuses the file", async () => {
    vi.stubEnv("ANALYTICS_SERVICE_KEY", "a".repeat(32));
    vi.stubGlobal("fetch", async () => Response.json({ ready: true }));
    const from = vi.fn().mockReturnValue({ upload: async () => ({ error: { message: "internal" } }) });
    vi.mocked(createClient).mockResolvedValue({
      rpc: async () => ({ data: true }),
    auth: { getUser: async () => ({ data: { user: { id: crypto.randomUUID() } } }) },
      storage: { from },
    } as any);
    const form = new FormData();
    form.set("file", new File(["symbol,price\nA,1"], "fills.csv", { type: "text/csv" }));
    const res = await upload(new NextRequest(site, { method: "POST", body: form }));
    expect(from).toHaveBeenCalledWith("trade-imports");
    expect(res.status).toBe(503);
    expect(await res.text()).not.toContain("internal");
  });
});

it("caps refreshed cookies and preserves removal", () => {
  expect(sessionCookie({ maxAge: 31536000, httpOnly: false })).toMatchObject({
    httpOnly: true, sameSite: "lax", maxAge: 604800,
  });
  expect(sessionCookie({ maxAge: 0 }).maxAge).toBe(0);
});
