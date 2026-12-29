import { redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { getCurrentProfile, signOut } from "@/lib/auth/actions";
import { ThemeToggle } from "@/components/theme/ThemeToggle";
import { BrandLogo } from "@/components/brand/BrandLogo";
import { DashboardNav, WorkspaceBreadcrumbs } from "@/components/dashboard/DashboardNav";
import { DashboardTransition } from "@/components/dashboard/dashboard-transition";

export default async function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { user, profile } = await getCurrentProfile();
  if (!user) redirect("/login");
  const displayName = profile?.display_name || user?.email?.split("@")[0] || "Trader";

  return (
    <div className="workspace-shell">
      <header className="workspace-nav workspace-sidebar sticky z-50 flex items-center justify-between">
        {/* Brand & Nav */}
        <div className="workspace-menu flex items-center min-w-0">
          <div className="shrink-0">
            <BrandLogo variant="horizontal" size="md" href="/dashboard" />
          </div>
          <div className="min-w-0">
            <DashboardNav />
          </div>
        </div>

        {/* Right Actions: Session, Theme Toggle & Sign Out */}
        <div className="workspace-tools flex items-center gap-2 shrink-0">
          {/* Live Market Session Status Indicator */}
          <div className="session-badge hidden xl:flex items-center space-x-2 px-2.5 py-1 rounded-small bg-slate-100/80 dark:bg-white/[0.04] border border-slate-200 dark:border-white/[0.08] text-caption tabular-nums text-slate-600 dark:text-slate-400">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
            <span>NSE/BSE • 09:15 - 15:30 IST</span>
          </div>

          <ThemeToggle />

          <div className="workspace-profile hidden sm:flex items-center space-x-2.5 px-2.5 py-1 rounded-control bg-slate-100/90 dark:bg-white/[0.04] border border-slate-200/80 dark:border-white/[0.08] transition hover:border-brand/40">
            <div className="w-9 h-9 shrink-0 rounded-full bg-action text-white flex items-center justify-center text-ui font-bold tabular-nums shadow-panel">
              {displayName.charAt(0).toUpperCase()}
            </div>
            <div className="text-left min-w-0 break-words">
              <div className="text-ui font-bold text-slate-900 dark:text-slate-100 leading-tight">{displayName}</div>
              <div className="text-caption text-slate-500 dark:text-slate-400 capitalize">{profile?.role || "Trader"}</div>
            </div>
          </div>

          <form action={signOut}>
            <button
              type="submit"
              className="button-outline !h-8 !px-3 text-ui flex items-center space-x-1.5 text-slate-600 dark:text-slate-300 hover:text-rose-600 dark:hover:text-rose-400 hover:border-rose-400 transition"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </form>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="workspace-body w-full min-w-0 mx-auto">
        <WorkspaceBreadcrumbs />
        <DashboardTransition>{children}</DashboardTransition>
      </main>
    </div>
  );
}
