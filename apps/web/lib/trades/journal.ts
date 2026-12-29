import { analyticsRequest } from "@/lib/security/analytics";

export const JOURNAL_UNAVAILABLE = "The trade journal is unavailable. Please try again later.";

export async function journalRequest(operation: "ready" | "commit" | "remove", body: unknown) {
  try {
    const response = await analyticsRequest(
      "/api/v1/trades/" + operation, body, operation === "ready" ? 10000 : 60000
    );
    if (response.status >= 500 || response.status === 401) {
      console.error("Journal request failed", operation, response.status);
      return null;
    }
    return response;
  } catch {
    console.error("Journal service unreachable", operation);
    return null;
  }
}

export async function journalReady() {
  const response = await journalRequest("ready", {});
  if (!response?.ok) return false;
  const result = await response.json().catch(() => null);
  return result?.ready === true;
}
