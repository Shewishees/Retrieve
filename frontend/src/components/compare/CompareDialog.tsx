import { useEffect, useMemo, useState } from "react";
import { Check, Copy, Download, Eye, Loader2, Sparkles, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { RtfBadge, VerificationBadge } from "@/components/ui/status-badges";
import { api } from "@/lib/api";
import { cn, triggerBlobDownload } from "@/lib/utils";
import type { DatasetItem } from "@/types/dataset";

interface CompareDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  compareIds: number[];
  onRemoveCompareId: (id: number) => void;
  onClearCompare: () => void;
  onOpenDetail: (id: number) => void;
}

interface CompareRowDef {
  label: string;
  keyValue: (it: DatasetItem) => string;
  render: (it: DatasetItem) => React.ReactNode;
}

export function CompareDialog({
  open,
  onOpenChange,
  compareIds,
  onRemoveCompareId,
  onClearCompare,
  onOpenDetail,
}: CompareDialogProps) {
  const [items, setItems] = useState<DatasetItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [onlyDiff, setOnlyDiff] = useState(false);
  const [highlightDiff, setHighlightDiff] = useState(true);
  const [copiedMd, setCopiedMd] = useState(false);

  useEffect(() => {
    if (!open || !compareIds.length) return;
    setLoading(true);
    api
      .compareDatasets(compareIds)
      .then((res) => setItems(res.items || []))
      .catch((err) => {
        toast.error("加载对比数据失败：" + (err instanceof Error ? err.message : String(err)));
        onOpenChange(false);
      })
      .finally(() => setLoading(false));
  }, [open, compareIds, onOpenChange]);

  const handleExport = async (fmt: "markdown" | "csv" | "bibtex", filename: string) => {
    try {
      const blob = await api.exportDatasets(compareIds, fmt);
      triggerBlobDownload(blob, filename);
      toast.success(`已导出 ${filename}`);
    } catch (err) {
      toast.error("导出失败：" + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleCopyMarkdown = async () => {
    try {
      const blob = await api.exportDatasets(compareIds, "markdown");
      const text = await blob.text();
      await navigator.clipboard.writeText(text);
      setCopiedMd(true);
      toast.success("已复制 Markdown 对比表到剪贴板");
      setTimeout(() => setCopiedMd(false), 1600);
    } catch {
      toast.error("复制失败");
    }
  };

  const rows: CompareRowDef[] = useMemo(
    () => [
      { label: "领域", keyValue: (it) => it.domain || "-", render: (it) => it.domain },
      { label: "细分对象", keyValue: (it) => it.sub_object || "-", render: (it) => it.sub_object || "-" },
      {
        label: "PHM 任务",
        keyValue: (it) => (it.tasks || []).join(" / ") || "-",
        render: (it) => (it.tasks || []).join(" / ") || "-",
      },
      {
        label: "全寿命 (RTF)",
        keyValue: (it) => it.run_to_failure || "unknown",
        render: (it) => <RtfBadge rtf={it.run_to_failure} domain={it.domain} />,
      },
      {
        label: "物理信号",
        keyValue: (it) => (it.signals || []).join("、") || "-",
        render: (it) => (it.signals || []).join("、") || "-",
      },
      { label: "原始体积", keyValue: (it) => it.size_raw || "未知", render: (it) => it.size_raw || "未知" },
      { label: "数据格式", keyValue: (it) => it.data_format || "-", render: (it) => it.data_format || "-" },
      { label: "样本规模", keyValue: (it) => it.sample_scale || "-", render: (it) => it.sample_scale || "-" },
      {
        label: "工况特征",
        keyValue: (it) => it.operating_conditions || "-",
        render: (it) => it.operating_conditions || "-",
      },
      {
        label: "失效/标签定义",
        keyValue: (it) => it.failure_definition || "-",
        render: (it) => it.failure_definition || "-",
      },
      { label: "核心坑点提醒", keyValue: (it) => it.pitfalls || "-", render: (it) => it.pitfalls || "-" },
      {
        label: "检索关键词",
        keyValue: (it) =>
          [...(it.keywords_zh || []).slice(0, 5), ...(it.keywords_en || []).slice(0, 4)].join(", ") || "-",
        render: (it) =>
          [...(it.keywords_zh || []).slice(0, 5), ...(it.keywords_en || []).slice(0, 4)].join(", ") || "-",
      },
      {
        label: "实测剖析状态",
        keyValue: (it) => it.verification_status || "metadata_only",
        render: (it) =>
          VerificationBadge({ status: it.verification_status }) || (
            <span className="text-[var(--text-muted)]">仅元数据</span>
          ),
      },
    ],
    []
  );

  const annotatedRows = useMemo(() => {
    return rows.map((row) => {
      const vals = items.map((it) => row.keyValue(it));
      const hasDiff = items.length > 1 && new Set(vals).size > 1;
      return { ...row, hasDiff };
    });
  }, [rows, items]);

  const visibleRows = onlyDiff ? annotatedRows.filter((r) => r.hasDiff) : annotatedRows;

  const handleRemoveColumn = (id: number) => {
    const remaining = items.filter((x) => x.id !== id);
    onRemoveCompareId(id);
    if (remaining.length < 2) {
      toast.info("对比条目不足 2 个，已返回列表继续选型");
      onOpenChange(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent maxWidthClass="max-w-6xl">
        <DialogHeader>
          <DialogTitle>多数据集横向对比矩阵</DialogTitle>
          <DialogDescription>
            已选 {items.length} 个数据集，支持差异高亮、单列移除及多格式导出
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="primary" size="sm" onClick={handleCopyMarkdown}>
              {copiedMd ? (
                <Check className="h-3.5 w-3.5" strokeWidth={1.65} />
              ) : (
                <Copy className="h-3.5 w-3.5" strokeWidth={1.65} />
              )}
              {copiedMd ? "已复制 Markdown" : "复制 Markdown"}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExport("markdown", "phm_compare_report.md")}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.65} />
              导出 Markdown
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExport("csv", "phm_compare.csv")}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.65} />
              导出 CSV
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => handleExport("bibtex", "phm_compare.bib")}
            >
              <Download className="h-3.5 w-3.5" strokeWidth={1.65} />
              导出 BibTeX
            </Button>

            <div className="ml-auto flex flex-wrap items-center gap-4">
              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] select-none">
                <Checkbox
                  checked={highlightDiff}
                  onCheckedChange={(chk) => setHighlightDiff(chk === true)}
                />
                <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.65} />
                <span>高亮差异项</span>
              </label>

              <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)] select-none">
                <Checkbox
                  checked={onlyDiff}
                  onCheckedChange={(chk) => setOnlyDiff(chk === true)}
                />
                <span>仅看差异</span>
              </label>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  onClearCompare();
                  onOpenChange(false);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                清空勾选
              </Button>
            </div>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16 text-[var(--text-muted)] gap-2">
              <Loader2 className="h-5 w-5 animate-spin" strokeWidth={1.65} />
              <span>正在生成对比矩阵...</span>
            </div>
          ) : (
            <div className="max-h-[62vh] overflow-auto rounded-[16px] border border-[var(--border-hairline)]">
              <table className="w-full border-collapse text-left text-[0.78rem]">
                <thead className="sticky top-0 z-20">
                  <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-recessed)]">
                    <th className="sticky left-0 z-30 min-w-[8.25rem] bg-[var(--surface-recessed)] px-3.5 py-2.5 font-semibold text-[var(--text-muted)] border-r border-[var(--border-hairline)]">
                      对比维度
                    </th>
                    {items.map((it) => (
                      <th
                        key={it.id}
                        className="min-w-[13.75rem] bg-[var(--surface-recessed)] px-3.5 py-2.5 font-semibold text-[var(--text-primary)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="line-clamp-2 leading-snug">{it.name}</span>
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                onOpenChange(false);
                                onOpenDetail(it.id);
                              }}
                              title="查看详情"
                              aria-label={`查看 ${it.name} 详情`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:bg-[var(--surface)] hover:text-[var(--accent)]"
                            >
                              <Eye className="h-3.5 w-3.5" strokeWidth={1.65} />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleRemoveColumn(it.id)}
                              title="移出对比"
                              aria-label={`移出 ${it.name}`}
                              className="inline-flex h-6 w-6 items-center justify-center rounded-[7px] text-[var(--text-muted)] hover:bg-[#C23B2B]/12 hover:text-[#A32E20] dark:hover:text-[#F08074]"
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={1.65} />
                            </button>
                          </div>
                        </div>
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-hairline)]">
                  {visibleRows.map((row) => (
                    <tr
                      key={row.label}
                      className={cn(
                        highlightDiff && row.hasDiff && "bg-[#3B63B8]/[0.06] dark:bg-[#8AA9EC]/[0.08]",
                        highlightDiff && !row.hasDiff && !onlyDiff && "opacity-65"
                      )}
                    >
                      <th className="sticky left-0 z-10 bg-[var(--surface)] px-3.5 py-2.5 font-medium text-[var(--text-muted)] border-r border-[var(--border-hairline)] align-top">
                        <div className="flex items-center gap-1.5">
                          <span>{row.label}</span>
                          {highlightDiff && row.hasDiff && (
                            <span
                              className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] shrink-0"
                              title="此维度在所选数据集中存在差异"
                            />
                          )}
                        </div>
                      </th>
                      {items.map((it) => (
                        <td
                          key={it.id}
                          className="px-3.5 py-2.5 text-[var(--text-secondary)] align-top leading-relaxed"
                        >
                          {row.render(it)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
