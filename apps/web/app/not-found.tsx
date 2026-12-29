import React from "react";
import Link from "next/link";
import { ArrowLeft, Compass } from "lucide-react";

export const metadata = {
  title: "404 - Page Not Found | TradeLens",
  description: "The requested page does not exist or has been moved.",
};

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-background dark:bg-slate-950 text-slate-900 dark:text-slate-100 selection:bg-brand selection:text-white">
      <div className="surface-panel max-w-md w-full p-8 rounded-panel border border-slate-200/80 dark:border-white/[0.08] bg-white dark:bg-slate-900 shadow-xl text-center space-y-5 animate-fade-in">
        <div className="w-14 h-14 mx-auto rounded-full bg-blue-500/10 text-accent flex items-center justify-center">
          <Compass className="w-7 h-7" />
        </div>

        <div className="space-y-1.5">
          <div className="text-ui tabular-nums font-bold text-accent uppercase tracking-wider">
            Error 404
          </div>
          <h1 className="text-2xl font-extrabold text-slate-900 dark:text-white">
            Page Not Found
          </h1>
          <p className="text-ui sm:text-copy text-slate-600 dark:text-slate-400 leading-relaxed">
            The page or resource you are looking for does not exist, was moved, or the development chunk was invalidated.
          </p>
        </div>

        <div className="pt-2">
          <Link
            href="/dashboard"
            className="button-primary !h-9 !px-5 text-ui font-bold inline-flex items-center space-x-2 shadow-panel"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Return to Dashboard</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
