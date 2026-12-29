"use server";

import { createClient } from "@/lib/supabase/server";
import { clearImports } from "./storage";
import { revalidatePath } from "next/cache";

export interface ActionResponse {
  success: boolean;
  error?: string | null;
}

/**
 * Permanently deletes the authenticated user's account and all associated
 * database rows, storage files, and authentication records.
 * Conforms to the Right to Erasure under Indian DPDP Act 2023 Sec 12(3).
 */
export async function deleteAccountAction(confirmationPhrase: string): Promise<ActionResponse> {
  try {
    if (confirmationPhrase !== "DELETE MY ACCOUNT") {
      return {
        success: false,
        error: "Confirmation phrase must exactly match 'DELETE MY ACCOUNT'.",
      };
    }

    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return { success: false, error: "Not authenticated" };
    }

    // Storage is external to PostgreSQL and must be cleared while the session is valid.
    await clearImports(supabase, user.id);
    const { error } = await supabase.rpc("delete_user_account");
    if (error) return { success: false, error: "Account deletion incomplete. Please contact support." };
    await supabase.auth.signOut({ scope: "local" });
    revalidatePath("/", "layout");
    return { success: true, error: null };
  } catch {
    return { success: false, error: "Unable to confirm account deletion. Please contact support." };
  }
}
