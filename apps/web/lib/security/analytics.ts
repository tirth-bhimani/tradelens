export function analyticsRequest(path: string, body: unknown, timeout: number, cronSecret?: string) {
  const key = process.env.ANALYTICS_SERVICE_KEY;
  const url = new URL(process.env.ANALYTICS_SERVICE_URL || "http://127.0.0.1:8000");
  if (!key || key.trim().length < 32 ||
      (url.protocol !== "https:" && !(url.protocol === "http:" && ["localhost", "127.0.0.1"].includes(url.hostname)))) {
    throw new Error("Secure analytics service unavailable");
  }
  return fetch(new URL(path, url.origin), {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Analytics-Key": key, ...(cronSecret ? { Authorization: "Bearer " + cronSecret } : {}) },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
    redirect: "error",
    cache: "no-store",
  });
}
