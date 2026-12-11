import { cn } from "@/lib/utils";

export function Skeleton({ className }: { className?: string }) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-[12px] bg-[#141311]/[0.06] dark:bg-[#FCF9F7]/[0.08]",
        className
      )}
    />
  );
}
