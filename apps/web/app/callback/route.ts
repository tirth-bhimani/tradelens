import { safeDestination } from "@/lib/auth/redirect";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAppOrigin } from "@/lib/config/app-origin";

export const dynamic = "force-dynamic";

/**
 * Handles OAuth callback code exchange to establish user session.
 */
export async function GET(request: NextRequest) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");
  const rawNext = requestUrl.searchParams.get("next") || "/dashboard";

  const destination = safeDestination(rawNext);
  const origin = getAppOrigin() || requestUrl.origin;

  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);

    if (!error) {
      return NextResponse.redirect(new URL(destination, origin));
    }


  }

  // Redirect to login with error query param if exchange failed or code missing
  return NextResponse.redirect(
    new URL("/login?error=OAuth+authentication+failed.+Please+try+again.", origin)
  );
}
