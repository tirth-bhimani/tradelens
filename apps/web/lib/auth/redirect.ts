export function safeDestination(raw: unknown) {
  if (typeof raw !== "string" || !raw.startsWith("/") || raw.startsWith("//") || /[\\\x00-\x1f\x7f]/.test(raw)) return "/dashboard";
  const url = new URL(raw, "https://local.invalid");
  return url.origin === "https://local.invalid" && !url.pathname.startsWith("//")
    ? url.pathname + url.search + url.hash
    : "/dashboard";
}
