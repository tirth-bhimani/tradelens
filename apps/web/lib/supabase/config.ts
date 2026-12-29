import type { CookieOptions } from "@supabase/ssr";
import { isPublicKey } from "./public-key.mjs";

export const sessionOptions = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: 60 * 60 * 24 * 7,
};

export function supabaseConfig() {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!supabaseUrl || !supabaseAnonKey || !isPublicKey(supabaseAnonKey) ||
      (process.env.NODE_ENV === "production" && new URL(supabaseUrl).protocol !== "https:")) {
    throw new Error("Invalid Supabase configuration");
  }
  return { supabaseUrl, supabaseAnonKey };
}

// The SSR library sets its own maxAge after merging cookieOptions.
// Enforce the application limit at the final write, preserving deletion cookies.
export function sessionCookie(options: CookieOptions = {}) {
  return {
    ...options, ...sessionOptions,
    maxAge: Math.min(options.maxAge ?? sessionOptions.maxAge, sessionOptions.maxAge),
  };
}
