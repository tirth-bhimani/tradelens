"use server";

import { safeDestination } from "./redirect";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/config/app-origin";

export interface AuthState {
  error?: string | null;
  success?: boolean;
  message?: string | null;
}

/**
 * Log in using email and password, forwarding to requested deep link.
 */
export async function loginWithEmail(
  prevState: AuthState | null,
  formData: FormData
): Promise<AuthState> {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const rawRedirect = (formData.get("redirectTo") as string) || "/dashboard";

  const destination = safeDestination(rawRedirect);

  if (typeof email !== "string" || !email || email.length > 254 || typeof password !== "string" || !password || password.length > 1024) {
    return { error: "Email and password are required." };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });

  if (error) {
    return { error: "Sign-in failed. Check your credentials and try again." };
  }

  revalidatePath("/", "layout");
  redirect(destination);
}

// Return only approved guidance. Never expose provider details or account existence.
function signupErrorMessage(error: { code?: string; status?: number; name?: string }) {
  if (error.status === 429 || error.code === "over_request_rate_limit" || error.code === "over_email_send_rate_limit") {
    return "Too many signup attempts. Please wait a few minutes before trying again.";
  }
  if (error.status === 0 || error.code === "request_timeout" || error.name === "AuthRetryableFetchError") {
    return "Could not reach the signup service. Check your connection and try again.";
  }
  switch (error.code) {
    case "weak_password":
      return "Please use a stronger password. Try a longer, unique password with upper and lowercase letters, numbers, and symbols.";
    case "email_address_invalid":
      return "Please check your email address for typos and use a valid email domain.";
    case "email_address_not_authorized":
      return "The email service cannot send to this address. Please contact support.";
    case "signup_disabled":
    case "email_provider_disabled":
      return "Email signup is currently disabled. Please contact support.";
    case "captcha_failed":
      return "Signup verification failed. Refresh the page and try again.";
    default:
      return (error.status ?? 0) >= 500
        ? "The signup service is temporarily unavailable. Please try again later."
        : "Could not complete signup. Check your details or try signing in if you already have an account.";
  }
}

/**
 * Register a new trader account using email and password.
 * The database trigger `on_auth_user_created` automatically initializes the profile row.
 */
export async function signupWithEmail(
  prevState: AuthState | null,
  formData: FormData
): Promise<AuthState> {
  const email = formData.get("email") as string;
  const password = formData.get("password") as string;
  const confirmPassword = formData.get("confirmPassword") as string;

  if (typeof email !== "string" || !email || email.length > 254 || typeof password !== "string" || !password || password.length > 1024) {
    return { error: "Email and password are required." };
  }

  if (password.length < 8) {
    return { error: "Password must be at least 8 characters long." };
  }

  if (password !== confirmPassword) {
    return { error: "Passwords do not match." };
  }

  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    email,
    password,
  });

  if (error) {
    // Keep diagnostics server-side. Provider messages can include personal data.
    if (process.env.NODE_ENV === "development") {
      const knownCodes = new Set([
        "user_already_exists", "email_exists", "identity_already_exists",
        "validation_failed", "email_address_invalid", "email_address_not_authorized",
        "weak_password", "over_request_rate_limit", "over_email_send_rate_limit",
        "request_timeout", "signup_disabled", "email_provider_disabled",
        "captcha_failed", "bad_json", "bad_jwt", "unexpected_failure",
      ]);
      const code = error.code && knownCodes.has(error.code) ? error.code : "unknown";
      const status = Number.isInteger(error.status) ? error.status : 0;
      console.warn(`[signup] rejected code=${code} status=${status}`);
    }
    return { error: signupErrorMessage(error) };
  }

  // If email confirmation is required and no active session was established yet
  if (data?.user && !data.session) {
    return {
      success: true,
      message:
        "Account created! Please check your email to confirm your account before signing in.",
    };
  }

  revalidatePath("/", "layout");
  redirect("/onboarding");
}

/**
 * Initiate Google OAuth authentication flow with hardened redirect URL detection.
 */
export async function signInWithGoogle(): Promise<void> {
  const supabase = await createClient();
  const configuredAppUrl = getAppOrigin();

  let appUrl: string;
  if (configuredAppUrl) {
    appUrl = configuredAppUrl;
  } else if (process.env.NODE_ENV === "production") {
    throw new Error("NEXT_PUBLIC_APP_URL environment variable must be configured in production.");
  } else {
    // Safe development fallback strictly pinned to localhost
    const headerList = await headers();
    const host = headerList.get("host") || "localhost:3000";
    const isLocalhost = /^(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(host);
    const safeHost = isLocalhost ? host : "localhost:3000";
    appUrl = `http://${safeHost}`;
  }

  const { data, error } = await supabase.auth.signInWithOAuth({
    provider: "google",
    options: {
      redirectTo: `${appUrl}/callback`,
    },
  });

  if (error) {
    redirect("/login?error=Google+sign-in+failed");
  }

  if (data?.url) {
    redirect(data.url);
  }
}

/**
 * Sign out the current user session.
 */
export async function signOut(): Promise<void> {
  const supabase = await createClient();
  await supabase.auth.signOut();
  revalidatePath("/", "layout");
  redirect("/login");
}

/**
 * Complete the personalized onboarding wizard.
 */
export async function completeOnboarding(
  prevState: AuthState | null,
  formData: FormData
): Promise<AuthState> {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return { error: "Not authenticated. Please log in first." };
  }

  const displayName = formData.get("displayName") as string;
  const timezone = (formData.get("timezone") as string) || "Asia/Kolkata";
  const capitalStr = formData.get("startingCapital") as string;
  const startingCapital = capitalStr ? Number(capitalStr) : 0.0;

  const segmentEquity = formData.get("segment_equity");
  const segmentFno = formData.get("segment_fno");

  const tradingSegments: string[] = [];
  if (segmentEquity) tradingSegments.push("EQUITY");
  if (segmentFno) tradingSegments.push("FNO");
  if (tradingSegments.length === 0) tradingSegments.push("EQUITY", "FNO");

  if (typeof displayName !== "string" || !displayName.trim() || displayName.length > 100 || typeof timezone !== "string" || timezone.length > 64) {
    return { error: "Display name is required." };
  }

  if (!Number.isFinite(startingCapital) || startingCapital >= 1e12 || startingCapital < 0) {
    return { error: "Starting capital must be a valid positive amount." };
  }

  const { error } = await supabase.from("profiles").update(
    {
      display_name: displayName.trim(),
      timezone,
      starting_capital: startingCapital,
      trading_segments: tradingSegments,
      updated_at: new Date().toISOString(),
    }
  ).eq("id", user.id).select("id").single();

  if (error) {
    return { error: `Failed to save profile.` };
  }

  revalidatePath("/", "layout");
  redirect("/dashboard");
}

/**
 * Deduplicated user profile resolution cached per Next.js render cycle.
 */
export const getCurrentProfile = cache(async () => {
  const cookieStore = await cookies();
  const allCookies = cookieStore.getAll();
  const hasAuthToken = allCookies.some(
    (c) => c.name.includes("-auth-token") || c.name.startsWith("sb-")
  );

  if (!hasAuthToken) {
    return { user: null, profile: null };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) return { user: null, profile: null };

  const { data: profile } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .single();

  return { user, profile };
});
