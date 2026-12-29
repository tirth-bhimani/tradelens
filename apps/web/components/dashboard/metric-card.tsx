import React from "react";
import { MetricCardSkeleton } from "./metrics-skeleton";

export interface MetricCardProps {
  label: string;
  value: React.ReactNode;
  subValue?: React.ReactNode;
  trend?: "positive" | "negative" | "neutral";
  icon?: React.ComponentType<{ className?: string }>;
  badge?: React.ReactNode;
  tooltip?: string;
  isLoading?: boolean;
  className?: string;
  dataTestId?: string;
}

/**
 * MetricCard
 *
 * Institutional trading KPI card with clean hairline borders,
 * tabular numerals, optional trend coloring, and integrated skeleton loading.
 */
export function MetricCard({
  label,
  value,
  subValue,
  trend = "neutral",
  icon: Icon,
  badge,
  tooltip,
  isLoading = false,
  className = "",
  dataTestId,
}: MetricCardProps) {
  if (isLoading) {
    return <MetricCardSkeleton />;
  }

  const valueColorClass =
    trend === "positive"
      ? "text-emerald-600 dark:text-emerald-400"
      : trend === "negative"
      ? "text-rose-600 dark:text-rose-400"
      : "text-slate-900 dark:text-white";

  return (
    <div
      data-testid={dataTestId || "metric-card"}
      title={tooltip}
      className={`metric-panel surface-panel space-y-2 group ${className}`}
    >
      <div className="flex items-center justify-between text-slate-500 dark:text-slate-400 text-ui font-medium">
        <span className="pr-1 tracking-tight">{label}</span>
        <div className="flex items-center space-x-1.5 shrink-0">
          {badge}
          {Icon && <Icon className="metric-icon" />}
        </div>
      </div>

      <div className={`metric-value text-xl sm:text-2xl font-bold tracking-tight tabular-nums break-words transition-colors ${valueColorClass}`}>
        {value}
      </div>

      {subValue && (
        <div className="text-caption text-slate-500 dark:text-slate-400 break-words tabular-nums">
          {subValue}
        </div>
      )}
    </div>
  );
}
