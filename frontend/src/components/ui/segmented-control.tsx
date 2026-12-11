import * as React from "react";
import { motion } from "motion/react";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: React.ReactNode;
  icon?: React.ReactNode;
}

interface SegmentedControlProps<T extends string> {
  value: T;
  onValueChange: (val: T) => void;
  options: SegmentedOption<T>[];
  layoutId: string;
  size?: "sm" | "md";
  className?: string;
}

export function SegmentedControl<T extends string>({
  value,
  onValueChange,
  options,
  layoutId,
  size = "md",
  className,
}: SegmentedControlProps<T>) {
  return (
    <div
      role="tablist"
      className={cn(
        "relative inline-flex items-center rounded-full bg-[var(--surface-recessed)] p-[3px] border border-[var(--border-hairline)]",
        className
      )}
    >
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onValueChange(opt.value)}
            className={cn(
              "relative z-10 inline-flex items-center justify-center gap-1.5 rounded-full font-medium transition-colors duration-150 select-none apple-focus",
              size === "sm" ? "h-7 px-3 text-xs" : "h-7 px-3.5 text-[0.8125rem]",
              active
                ? "text-[var(--text-primary)]"
                : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            )}
          >
            {active && (
              <motion.span
                layoutId={layoutId}
                transition={{ type: "spring", bounce: 0, duration: 0.3 }}
                className="absolute inset-0 rounded-full bg-[var(--surface)] shadow-[0_1px_3px_rgba(20,19,17,0.08),0_0_0_1px_rgba(20,19,17,0.04)] dark:shadow-[0_1px_3px_rgba(0,0,0,0.42),0_0_0_1px_rgba(252,249,247,0.07)]"
                style={{ zIndex: -1 }}
              />
            )}
            {opt.icon}
            <span>{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}
