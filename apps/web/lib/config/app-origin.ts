/**
 * Resolve the public application origin for redirects and origin checks.
 * Render supplies RENDER_EXTERNAL_URL at runtime for deployed web services.
 */
export function getAppOrigin(): string | null {
  const configured = process.env.NEXT_PUBLIC_APP_URL || process.env.RENDER_EXTERNAL_URL;
  if (!configured) return null;
  try {
    const url = new URL(configured);
    if (
      (url.protocol !== "https:" && process.env.NODE_ENV === "production") ||
      url.username ||
      url.password
    ) return null;
    return url.origin;
  } catch {
    return null;
  }
}
