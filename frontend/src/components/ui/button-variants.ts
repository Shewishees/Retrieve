import { cva } from "class-variance-authority";

export const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap text-[0.8125rem] font-medium transition-[background-color,border-color,color,transform,box-shadow] duration-150 active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50 apple-focus select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-bg-hover)] shadow-[0_1px_2px_rgba(20,19,17,0.16)]",
        secondary:
          "bg-[var(--surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:bg-[var(--surface-hover)] hover:border-[var(--border-strong)] shadow-[0_1px_2px_rgba(20,19,17,0.03)]",
        ghost:
          "bg-transparent text-[var(--text-secondary)] hover:bg-[#141311]/[0.05] dark:hover:bg-[#FCF9F7]/[0.08] hover:text-[var(--text-primary)]",
        subtle:
          "bg-[var(--surface-recessed)] text-[var(--text-primary)] hover:bg-[#141311]/[0.08] dark:hover:bg-[#FCF9F7]/[0.12]",
        danger:
          "bg-[#C23B2B]/[0.09] text-[#A32E20] dark:bg-[#F08074]/[0.14] dark:text-[#F08074] border border-[#C23B2B]/20 dark:border-[#F08074]/25 hover:bg-[#C23B2B]/[0.15]",
        link: "bg-transparent text-[var(--accent)] hover:underline underline-offset-4 px-0 h-auto",
      },
      size: {
        default: "h-9 px-4 rounded-full",
        sm: "h-8 px-3.5 text-xs rounded-full",
        xs: "h-7 px-2.5 text-xs rounded-[10px]",
        icon: "h-8 w-8 rounded-full",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "default",
    },
  }
);
