import { AnimatePresence, motion } from "motion/react";
import { GitCompareArrows, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { DatasetItem } from "@/types/dataset";

interface CompareDockProps {
  selectedItems: DatasetItem[];
  onRemove: (id: number) => void;
  onClear: () => void;
  onOpenCompare: () => void;
}

export function CompareDock({
  selectedItems,
  onRemove,
  onClear,
  onOpenCompare,
}: CompareDockProps) {
  const ready = selectedItems.length >= 2;

  return (
    <AnimatePresence>
      {selectedItems.length > 0 && (
        <motion.div
          initial={{ y: 90, opacity: 0 }}
          animate={{ y: 0, opacity: 1 }}
          exit={{ y: 90, opacity: 0 }}
          transition={{ type: "spring", bounce: 0, duration: 0.3 }}
          className="fixed bottom-4 left-1/2 z-40 w-[calc(100%-1.5rem)] max-w-3xl -translate-x-1/2 rounded-[20px] sm:rounded-full apple-float px-4 py-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-1.5 min-w-0 flex-1">
              <span className="text-xs font-semibold text-[var(--text-primary)] mr-1 whitespace-nowrap tabular-nums">
                已选对比 ({selectedItems.length}/5)
              </span>
              {selectedItems.map((it) => (
                <span
                  key={it.id}
                  className="inline-flex items-center gap-1 rounded-full bg-[var(--surface-recessed)] px-2.5 py-0.5 text-[0.7rem] font-medium text-[var(--text-primary)] max-w-[10rem]"
                >
                  <span className="truncate">{it.name}</span>
                  <button
                    type="button"
                    onClick={() => onRemove(it.id)}
                    aria-label={`移除 ${it.name}`}
                    className="rounded-full p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3 w-3" strokeWidth={1.65} />
                  </button>
                </span>
              ))}
              {!ready && (
                <span className="text-[0.7rem] text-[var(--text-muted)]">
                  再选 1 个数据集即可开启横向对比
                </span>
              )}
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <Button variant="ghost" size="xs" onClick={onClear}>
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                清空
              </Button>
              <Button
                variant={ready ? "primary" : "secondary"}
                size="sm"
                onClick={() => {
                  if (!ready) {
                    toast.info("请至少勾选 2 个数据集再进行横向对比");
                    return;
                  }
                  onOpenCompare();
                }}
                className={!ready ? "opacity-65" : undefined}
              >
                <GitCompareArrows className="h-3.5 w-3.5" strokeWidth={1.65} />
                横向对比 ({selectedItems.length})
              </Button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
