import { supabaseConfig, sessionOptions, sessionCookie } from "./config";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export const PROTECTED_ROUTES = [
  "/dashboard",
  "/onboarding",
  "/trades",
  "/imports",
  "/reconciliation",
  "/rule-lab", "/rules", "/coach", "/settings", "/tilt-autopsy", "/reports", "/insights",
];

export const AUTH_ROUTES = ["/login", "/signup"];

export function isProtectedRoute(pathname: string): boolean {
  return PROTECTED_ROUTES.some((route) => pathname === route || pathname.startsWith(route + "/"));
}

export function isAuthRoute(pathname: string): boolean {
  return AUTH_ROUTES.some((route) => pathname === route || pathname.startsWith(route + "/"));
}

export async function updateSession(request: NextRequest) {
  const pathname = request.nextUrl.pathname;
  const isProtected = isProtectedRoute(pathname);
  const isAuth = isAuthRoute(pathname);
  const next = () => NextResponse.next({ request: { headers: request.headers } });
  let response = next();
  const redirect = (path: string) => {
    const url = new URL(path, process.env.NEXT_PUBLIC_APP_URL || request.url);
    if (path === "/login") url.searchParams.set("redirectTo", pathname + request.nextUrl.search);
    const result = NextResponse.redirect(url);
    for (const cookie of response.cookies.getAll()) result.cookies.set(cookie);
    return result;
  };
  if (!request.cookies.getAll().some(c => c.name.startsWith("sb-"))) {
    return isProtected ? redirect("/login") : response;
  }
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: sessionOptions,
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll(changes: Array<{ name: string; value: string; options: CookieOptions }>) {
        changes.forEach(({ name, value }) => request.cookies.set(name, value));
        response = next();
        changes.forEach(({ name, value, options }) => response.cookies.set(name, value, sessionCookie(options)));
      },
    },
  });
  const { data: { user } } = await supabase.auth.getUser();
  if (!user && isProtected) return redirect("/login");
  if (user && isAuth && request.method === "GET") return redirect("/dashboard");
  return response;
}
