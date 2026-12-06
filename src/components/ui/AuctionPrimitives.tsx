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
      className={`min-w-0 max-w-full border border-white/[0.09] bg-[#12141a] ${className}`}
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
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.09] bg-[#0b0c10]/90 px-3.5 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-x-2.5 gap-y-1">
        <h3 className="font-display truncate text-xs font-bold uppercase tracking-[0.14em] text-[#f5f2eb]">
          {title}
        </h3>
        {meta && (
          <span className="font-mono text-[11px] font-medium text-neutral-400">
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
  valueClassName = "text-[#f5f2eb]",
}: {
  label: string;
  value: React.ReactNode;
  valueClassName?: string;
}) {
  return (
    <div className="min-w-0 border border-white/[0.08] bg-[#0b0c10] px-3 py-2">
      <div className="break-words text-[10px] font-bold uppercase tracking-[0.12em] text-neutral-400">
        {label}
      </div>
      <div className={`font-mono mt-0.5 break-words text-base font-bold tabular-nums ${valueClassName}`}>
        {value}
      </div>
    </div>
  );
}
