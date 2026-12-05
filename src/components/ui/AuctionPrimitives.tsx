import React from "react";

export function SectionFrame({
  children,
  className = "",
  accentColor,
}: {
  children: React.ReactNode;
  className?: string;
  accentColor?: string;
}) {
  return (
    <section
      className={`border border-[var(--ipl-border-subtle)] bg-[var(--ipl-bg-surface)] ${className}`}
      style={accentColor ? { borderTopColor: accentColor, borderTopWidth: "2px" } : undefined}
    >
      {children}
    </section>
  );
}

export function SectionHeader({
  title,
  meta,
  rightSlot,
}: {
  title: string;
  meta?: React.ReactNode;
  rightSlot?: React.ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-[var(--ipl-border-subtle)] bg-[#060a14]/80 px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-2.5">
        <h3 className="truncate text-[11px] font-extrabold uppercase tracking-[0.14em] text-[var(--ipl-text-primary)]">
          {title}
        </h3>
        {meta && (
          <span className="text-[11px] font-semibold text-[var(--ipl-text-muted)]">
            {meta}
          </span>
        )}
      </div>
      {rightSlot && <div className="shrink-0">{rightSlot}</div>}
    </div>
  );
}

export function MetricTile({
  label,
  value,
  valueClassName = "text-white",
}: {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="border border-white/[0.07] bg-[#060a14] px-3 py-2">
      <div className="text-[10px] font-bold uppercase tracking-[0.12em] text-[var(--ipl-text-muted)]">
        {label}
      </div>
      <div className={`mt-0.5 text-base font-black tabular-nums ${valueClassName}`}>
        {value}
      </div>
    </div>
  );
}
