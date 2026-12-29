import type { SupabaseClient } from "@supabase/supabase-js";

export async function clearImports(supabase: SupabaseClient, userId: string) {
  const bucket = supabase.storage.from("trade-imports");
  // Removal shifts the next page to offset zero. Stop if storage makes no progress.
  let previous: string | undefined;
  while (true) {
    const { data, error } = await bucket.list(userId, { limit: 100 });
    if (error || !data) throw new Error("Storage unavailable");
    if (!data.length) return;
    if (previous === data[0].name || data.some(f => !f.id || /[\/\\]/.test(f.name) || f.name === "..")) {
      throw new Error("Storage cleanup incomplete");
    }
    previous = data[0].name;
    const removed = await bucket.remove(data.map(f => userId + "/" + f.name));
    if (removed.error) throw new Error("Storage cleanup failed");
  }
}
