import { supabaseConfig, sessionOptions, sessionCookie } from "./config";
import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";

/**
 * Creates a server-side Supabase client reading and writing HTTP-only cookies.
 * Safe for use in Server Components, Server Actions, and Route Handlers.
 */
export async function createClient() {
  const cookieStore = await cookies();
  const { supabaseUrl, supabaseAnonKey } = supabaseConfig();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    cookieOptions: sessionOptions,
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: any }>) {
        try {
          cookiesToSet.forEach(({ name, value, options }) =>
            cookieStore.set(name, value, sessionCookie(options))
          );
        } catch {
          // The `setAll` method was called from a Server Component.
          // Ignored if middleware is refreshing sessions.
        }
      },
    },
  });
}

export async function requireUser() {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error("Not authenticated");
  return { supabase, user };
}
