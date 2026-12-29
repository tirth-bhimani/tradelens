import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { usePathname } from "next/navigation";
import { expect, it, vi } from "vitest";
import { WorkspaceBreadcrumbs } from "@/components/dashboard/DashboardNav";

vi.mock("next/navigation", () => ({ usePathname: vi.fn() }));

it.each([
  ["/dashboard", "Overview"],
  ["/trades", "Trade Log"],
  ["/imports", "Trade Imports"],
  ["/reconciliation", "Reconciliation"],
  ["/insights", "AI Insights"],
  ["/reports", "Weekly Reports"],
  ["/tilt-autopsy", "Tilt Autopsy"],
  ["/rules", "Personal Rulebook"],
  ["/rule-lab", "Rule Lab"],
  ["/coach/traders", "Student Cohort"],
  ["/coach/consent", "Coach Consent"],
  ["/settings/coach", "Revoke &amp; Manage Consent"],
  ["/settings/data", "Data &amp; Privacy (DPDP)"],
  ["/settings/notifications", "Notification Preferences"],
])("marks the current page and links to Overview from %s", (path, label) => {
  vi.mocked(usePathname).mockReturnValue(path);
  const html = renderToStaticMarkup(<WorkspaceBreadcrumbs />);
  expect(html).toContain('aria-label="Breadcrumb"');
  expect(html.match(/aria-current="page"/g)).toHaveLength(1);
  expect(html.split('aria-current="page"')[1]).toContain(label);
  expect(html.includes('href="/dashboard"')).toBe(path !== "/dashboard");
});
