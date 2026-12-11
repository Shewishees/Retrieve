import * as React from "react";
import { cn } from "@/lib/utils";

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  variant?: "default" | "outline" | "accent";
}

export function Badge({ className, variant = "default", ...props }: BadgeProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[0.7rem] font-medium leading-tight tracking-[0.01em] whitespace-nowrap",
        variant === "default" &&
          "bg-[var(--surface-recessed)] text-[var(--text-secondary)] border-transparent",
        variant === "outline" &&
          "bg-transparent text-[var(--text-secondary)] border-[var(--border-hairline)]",
        variant === "accent" &&
          "bg-[var(--accent-soft)] text-[var(--accent)] border-transparent",
        className
      )}
      {...props}
    />
  );
}
