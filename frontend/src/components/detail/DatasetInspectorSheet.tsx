import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertTriangle,
  ArrowUpRight,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  ExternalLink,
  FileBarChart2,
  GitCompareArrows,
  Info,
  Loader2,
  Maximize2,
  MoreHorizontal,
  Pencil,
  Quote,
  RefreshCw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input, Textarea } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Skeleton } from "@/components/ui/skeleton";
import { DomainBadge, RtfBadge, VerificationBadge } from "@/components/ui/status-badges";
import { api } from "@/lib/api";
import type { InspectorTab } from "@/lib/urlState";
import type { DatasetItem } from "@/types/dataset";

interface DatasetInspectorSheetProps {
  datasetId: number | null;
  activeTab: InspectorTab;
  onTabChange: (tab: InspectorTab) => void;
  orderedIds: number[];
  onNavigateId: (id: number) => void;
  onClose: () => void;
  onChanged: () => void;
  onKeywordClick: (kw: string) => void;
  isCompared: boolean;
  compareCount: number;
  onToggleCompare: (id: number, checked: boolean) => void;
}

function getHostname(url: string): string {
  try {
    return new URL(url).hostname;
  } catch {
    return url;
  }
}

export function DatasetInspectorSheet({
  datasetId,
  activeTab,
  onTabChange,
  orderedIds,
  onNavigateId,
  onClose,
  onChanged,
  onKeywordClick,
  isCompared,
  compareCount,
  onToggleCompare,
}: DatasetInspectorSheetProps) {
  const [item, setItem] = useState<DatasetItem | null>(null);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [discardConfirmAction, setDiscardConfirmAction] = useState<(() => void) | null>(null);
  const [rawJsonOpen, setRawJsonOpen] = useState(false);
  const [imageStamp, setImageStamp] = useState(() => Date.now());

  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [formName, setFormName] = useState("");
  const [formAliases, setFormAliases] = useState("");
  const [formKwZh, setFormKwZh] = useState("");
  const [formKwEn, setFormKwEn] = useState("");
  const [formTasks, setFormTasks] = useState("");
  const [formSignals, setFormSignals] = useState("");
  const [formRtf, setFormRtf] = useState("unknown");
  const [formHighlights, setFormHighlights] = useState("");
  const [formPitfalls, setFormPitfalls] = useState("");

  function syncForm(ds: DatasetItem) {
    setFormName(ds.name || "");
    setFormAliases((ds.aliases || []).join(", "));
    setFormKwZh((ds.keywords_zh || []).join(", "));
    setFormKwEn((ds.keywords_en || []).join(", "));
    setFormTasks((ds.tasks || []).join(", "));
    setFormSignals((ds.signals || []).join(", "));
    setFormRtf(ds.run_to_failure || "unknown");
    setFormHighlights(ds.analysis_highlights || "");
    setFormPitfalls(ds.pitfalls || "");
  }

  const isDirty = useMemo(() => {
    if (!editing || !item) return false;
    return (
      formName !== (item.name || "") ||
      formAliases !== (item.aliases || []).join(", ") ||
      formKwZh !== (item.keywords_zh || []).join(", ") ||
      formKwEn !== (item.keywords_en || []).join(", ") ||
      formTasks !== (item.tasks || []).join(", ") ||
      formSignals !== (item.signals || []).join(", ") ||
      formRtf !== (item.run_to_failure || "unknown") ||
      formHighlights !== (item.analysis_highlights || "") ||
      formPitfalls !== (item.pitfalls || "")
    );
  }, [
    editing,
    item,
    formName,
    formAliases,
    formKwZh,
    formKwEn,
    formTasks,
    formSignals,
    formRtf,
    formHighlights,
    formPitfalls,
  ]);

  useEffect(() => {
    if (datasetId === null) {
      setItem(null);
      setEditing(false);
      setLightboxOpen(false);
      setDeleteConfirmOpen(false);
      setDiscardConfirmAction(null);
      setRawJsonOpen(false);
      return;
    }

    const ctrl = new AbortController();
    setEditing(false);
    setRawJsonOpen(false);
    setLoading(true);
    api
      .getDataset(datasetId, ctrl.signal)
      .then((ds) => {
        setItem(ds);
        syncForm(ds);
        setImageStamp(Date.now());
      })
      .catch((err) => {
        if (err instanceof DOMException && err.name === "AbortError") return;
        toast.error("加载详情失败：" + (err instanceof Error ? err.message : String(err)));
        onClose();
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [datasetId]);

  const currentIdx = datasetId !== null ? orderedIds.indexOf(datasetId) : -1;
  const hasPrev = currentIdx > 0;
  const hasNext = currentIdx >= 0 && currentIdx < orderedIds.length - 1;

  const attemptGuardedAction = (action: () => void) => {
    if (isDirty) {
      setDiscardConfirmAction(() => action);
    } else {
      action();
    }
  };

  const handleClose = () => attemptGuardedAction(onClose);
  const handlePrev = () => {
    if (!hasPrev) return;
    attemptGuardedAction(() => onNavigateId(orderedIds[currentIdx - 1]));
  };
  const handleNext = () => {
    if (!hasNext) return;
    attemptGuardedAction(() => onNavigateId(orderedIds[currentIdx + 1]));
  };

  useEffect(() => {
    if (datasetId === null) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if (e.key === "Escape") {
        if (lightboxOpen) {
          setLightboxOpen(false);
          return;
        }
        if (deleteConfirmOpen || discardConfirmAction) return;
        e.stopPropagation();
        handleClose();
        return;
      }

      if (inEditable || editing || lightboxOpen || deleteConfirmOpen || discardConfirmAction) {
        return;
      }

      if (e.key === "ArrowUp" && hasPrev) {
        e.preventDefault();
        handlePrev();
      } else if (e.key === "ArrowDown" && hasNext) {
        e.preventDefault();
        handleNext();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const copyText = async (key: string, text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      toast.success(`已复制${label}`);
      setTimeout(() => setCopiedKey((cur) => (cur === key ? null : cur)), 1600);
    } catch {
      toast.error("剪贴板访问受限，请手动复制");
    }
  };

  const splitList = (s: string) =>
    s
      .split(/[,，]/)
      .map((x) => x.trim())
      .filter(Boolean);

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!item) return;
    setBusyAction("save");
    try {
      const updated = await api.updateDataset(item.id, {
        name: formName,
        aliases: splitList(formAliases),
        keywords_zh: splitList(formKwZh),
        keywords_en: splitList(formKwEn),
        tasks: splitList(formTasks),
        signals: splitList(formSignals),
        run_to_failure: formRtf,
        analysis_highlights: formHighlights,
        pitfalls: formPitfalls,
        analysis_source: "manual",
      });
      setItem(updated);
      syncForm(updated);
      setEditing(false);
      toast.success("已保存数据集修改");
      onChanged();
    } catch (err) {
      toast.error("保存失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusyAction(null);
    }
  };

  const handleAnalyze = async (mode: "rule" | "llm") => {
    if (!item) return;
    setBusyAction(mode);
    try {
      const res = await api.analyzeDataset(item.id, mode);
      setItem(res.dataset);
      syncForm(res.dataset);
      toast.success(res.message || "重分析完成");
      onChanged();
    } catch (err) {
      toast.error("分析失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusyAction(null);
    }
  };

  const handleProfileDownload = async () => {
    if (!item) return;
    setBusyAction("profile");
    toast.info("正在下载轻量样本并执行剖析，请稍候...");
    try {
      const res = await api.profileDataset(item.id, 300, false);
      setItem(res.dataset);
      syncForm(res.dataset);
      setImageStamp(Date.now());
      if (res.ok) toast.success(res.message);
      else toast.warning(res.message);
      onChanged();
    } catch (err) {
      toast.error("剖析提示：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusyAction(null);
    }
  };

  const handleUploadSample = async (file: File) => {
    if (!item) return;
    setBusyAction("upload");
    toast.info(`正在上传并剖析 ${file.name} ...`);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const res = await api.uploadDatasetSample(item.id, fd);
      setItem(res.dataset);
      syncForm(res.dataset);
      setImageStamp(Date.now());
      if (res.ok) toast.success(res.message);
      else toast.warning(res.message);
      onChanged();
    } catch (err) {
      toast.error("上传剖析失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusyAction(null);
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    }
  };

  const handleDelete = async () => {
    if (!item) return;
    setBusyAction("delete");
    try {
      await api.deleteDataset(item.id);
      toast.success(`已删除「${item.name}」`);
      setDeleteConfirmOpen(false);
      onClose();
      onChanged();
    } catch (err) {
      toast.error("删除失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setBusyAction(null);
    }
  };

  const prof = item?.profile || {};
  const hasProfile =
    item?.verification_status === "profiled" && Object.keys(prof).length > 0;
  const previewSrc = item?.preview_image_path
    ? `${item.preview_image_path}?t=${imageStamp}`
    : "";
  const numericStats = prof.sample_summary?.numeric_stats || [];

  return (
    <>
      <AnimatePresence>
        {datasetId !== null && (
          <div className="fixed inset-0 z-50 flex justify-end" role="dialog" aria-modal="true">
            {/* Warm Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={handleClose}
              className="fixed inset-0 bg-[#141311]/30 backdrop-blur-[4px]"
            />

            {/* Slide-Over Panel */}
            <motion.aside
              initial={{ x: "100%" }}
              animate={{ x: 0 }}
              exit={{ x: "100%" }}
              transition={{ type: "spring", bounce: 0, duration: 0.34 }}
              className="relative z-10 flex h-full w-full max-w-[min(52rem,94vw)] flex-col bg-[var(--surface)] border-l border-[var(--border-hairline)] shadow-[-12px_0_44px_rgba(20,19,17,0.12)]"
            >
              {/* Top Continuous Review Bar + Header */}
              <div className="border-b border-[var(--border-hairline)] px-6 py-4 shrink-0 space-y-3">
                {/* Navigation & Decision Controls */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <div className="inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface-recessed)] p-0.5">
                      <button
                        type="button"
                        disabled={!hasPrev}
                        onClick={handlePrev}
                        aria-label="上一个数据集"
                        title="上一个数据集 (↑)"
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)] disabled:opacity-35 apple-focus"
                      >
                        <ChevronUp className="h-3.5 w-3.5" strokeWidth={1.65} />
                      </button>
                      <button
                        type="button"
                        disabled={!hasNext}
                        onClick={handleNext}
                        aria-label="下一个数据集"
                        title="下一个数据集 (↓)"
                        className="inline-flex h-6 w-6 items-center justify-center rounded-full text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)] disabled:opacity-35 apple-focus"
                      >
                        <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.65} />
                      </button>
                    </div>
                    {currentIdx >= 0 && (
                      <span className="text-xs font-medium tabular-nums text-[var(--text-muted)]">
                        {currentIdx + 1} / {orderedIds.length}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {item && (
                      <Button
                        variant={isCompared ? "primary" : "secondary"}
                        size="sm"
                        onClick={() => onToggleCompare(item.id, !isCompared)}
                      >
                        <GitCompareArrows className="h-3.5 w-3.5" strokeWidth={1.65} />
                        <span>
                          {isCompared ? `已加入对比 (${compareCount}/5)` : "加入对比"}
                        </span>
                      </Button>
                    )}

                    {item && (
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            variant="secondary"
                            size="icon"
                            aria-label="更多操作"
                            title="更多操作"
                          >
                            {busyAction === "rule" || busyAction === "llm" ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />
                            ) : (
                              <MoreHorizontal className="h-4 w-4" strokeWidth={1.65} />
                            )}
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end">
                          <DropdownMenuItem
                            disabled={busyAction !== null}
                            onClick={() => handleAnalyze("rule")}
                          >
                            <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.65} />
                            规则重分析
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            disabled={busyAction !== null}
                            onClick={() => handleAnalyze("llm")}
                          >
                            <Sparkles className="h-3.5 w-3.5" strokeWidth={1.65} />
                            LLM 深度分析
                          </DropdownMenuItem>
                          <DropdownMenuItem onClick={() => setEditing((v) => !v)}>
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.65} />
                            {editing ? "退出编辑档案" : "编辑档案"}
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            destructive
                            disabled={busyAction !== null}
                            onClick={() => setDeleteConfirmOpen(true)}
                          >
                            <Trash2 className="h-3.5 w-3.5" strokeWidth={1.65} />
                            删除数据集
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    )}

                    <button
                      type="button"
                      onClick={handleClose}
                      aria-label="关闭检查器"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[var(--surface-recessed)] text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[#141311]/10 dark:hover:bg-[#FCF9F7]/15 transition-colors apple-focus"
                    >
                      <X className="h-4 w-4" strokeWidth={1.65} />
                    </button>
                  </div>
                </div>

                {/* Title & Badges */}
                {loading || !item ? (
                  <div className="space-y-2">
                    <Skeleton className="h-5 w-48 rounded-full" />
                    <Skeleton className="h-6 w-80" />
                  </div>
                ) : (
                  <div>
                    <div className="flex flex-wrap items-center gap-1.5 mb-2">
                      <DomainBadge domain={item.domain} seq={item.source_seq} />
                      <RtfBadge rtf={item.run_to_failure} domain={item.domain} />
                      <VerificationBadge status={item.verification_status} />
                      {item.primary_url && (
                        <a
                          href={item.primary_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="ml-auto inline-flex items-center gap-1 rounded-full border border-[var(--border-hairline)] px-2.5 py-0.5 text-[0.7rem] font-medium text-[var(--text-secondary)] hover:text-[var(--accent)] hover:border-[var(--accent)]/40 transition-colors"
                        >
                          <span>访问原始主页</span>
                          <ArrowUpRight className="h-3 w-3" strokeWidth={1.65} />
                        </a>
                      )}
                    </div>
                    <h2 className="font-editorial text-[1.3125rem] text-[var(--text-display)]">
                      {item.name}
                    </h2>
                    {item.aliases?.length > 0 && (
                      <p className="mt-1 text-xs text-[var(--text-muted)]">
                        别名：{item.aliases.join(" / ")}
                      </p>
                    )}
                  </div>
                )}

                {/* 3-Tab Switcher (hidden while editing) */}
                {!editing && !loading && item && (
                  <SegmentedControl
                    layoutId="inspector-tab-segment"
                    size="sm"
                    value={activeTab}
                    onValueChange={onTabChange}
                    className="w-full justify-between"
                    options={[
                      {
                        value: "overview",
                        label: "选型概览与避坑",
                        icon: <Info className="h-3.5 w-3.5" strokeWidth={1.65} />,
                      },
                      {
                        value: "profile",
                        label: "实测波形剖析",
                        icon: <FileBarChart2 className="h-3.5 w-3.5" strokeWidth={1.65} />,
                      },
                      {
                        value: "citation",
                        label: "引用与元数据",
                        icon: <Quote className="h-3.5 w-3.5" strokeWidth={1.65} />,
                      },
                    ]}
                  />
                )}
              </div>

              {/* Scrollable Inspector Body */}
              <div className="flex-1 overflow-y-auto px-6 py-5">
                {loading || !item ? (
                  <div className="space-y-4">
                    <Skeleton className="h-24 w-full" />
                    <Skeleton className="h-40 w-full" />
                    <Skeleton className="h-32 w-full" />
                  </div>
                ) : editing ? (
                  <form id="inspectorEditForm" onSubmit={handleSaveEdit} className="space-y-4">
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        在线编辑档案与检索关键词
                      </h3>
                      <span className="text-[0.7rem] text-[var(--text-muted)]">
                        多项请用逗号分隔
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          数据集名称
                        </label>
                        <Input value={formName} onChange={(e) => setFormName(e.target.value)} required />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          别名
                        </label>
                        <Input value={formAliases} onChange={(e) => setFormAliases(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          中文检索关键词
                        </label>
                        <Input value={formKwZh} onChange={(e) => setFormKwZh(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          英文检索关键词
                        </label>
                        <Input value={formKwEn} onChange={(e) => setFormKwEn(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          PHM 任务
                        </label>
                        <Input value={formTasks} onChange={(e) => setFormTasks(e.target.value)} />
                      </div>
                      <div>
                        <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                          物理信号
                        </label>
                        <Input value={formSignals} onChange={(e) => setFormSignals(e.target.value)} />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        是否全寿命 (Run-to-Failure)
                      </label>
                      <select
                        value={formRtf}
                        onChange={(e) => setFormRtf(e.target.value)}
                        className="h-9 w-full rounded-[11px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 text-[0.8125rem] text-[var(--text-primary)] apple-focus"
                      >
                        <option value="yes">yes (全寿命退化)</option>
                        <option value="no">no (离散故障/非连续退化)</option>
                        <option value="partial">partial (部分/混合)</option>
                        <option value="unknown">unknown (未知)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        科研要点
                      </label>
                      <Textarea
                        rows={3}
                        value={formHighlights}
                        onChange={(e) => setFormHighlights(e.target.value)}
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                        科研坑点与防泄漏提醒
                      </label>
                      <Textarea
                        rows={3}
                        value={formPitfalls}
                        onChange={(e) => setFormPitfalls(e.target.value)}
                      />
                    </div>
                  </form>
                ) : activeTab === "overview" ? (
                  <div className="space-y-6">
                    {/* Decoupled PHM Analysis & Pitfall Callouts */}
                    <section className="space-y-2.5">
                      <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                        PHM 分析要点与科研避坑提示
                      </h3>
                      <div className="flex items-start gap-2.5 rounded-[12px] border border-[#D2DEF7] bg-[#EDF2FC] px-3.5 py-3 text-[0.84375rem] leading-relaxed text-[#1E325C] dark:border-[#8AA9EC]/24 dark:bg-[#8AA9EC]/10 dark:text-[#F5F1EB]">
                        <Info className="h-4 w-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.65} />
                        <div>{item.analysis_highlights || "暂无分析要点"}</div>
                      </div>
                      <div className="flex items-start gap-2.5 rounded-[12px] border border-[#E6C2A3] bg-[#FCEBD9] px-3.5 py-3 text-[0.84375rem] leading-relaxed text-[#8C3B00] dark:border-[#EB9256]/24 dark:bg-[#EB9256]/12 dark:text-[#F2B484]">
                        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5 text-[#8C3B00] dark:text-[#F2B484]" strokeWidth={1.65} />
                        <div>{item.pitfalls || "暂无额外避坑提示"}</div>
                      </div>
                    </section>

                    {/* Structured Specs Grid */}
                    <section>
                      <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] mb-2.5">
                        工程规格与采集属性
                      </h3>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {[
                          ["细分对象", item.sub_object || "-"],
                          [`原始体积 (${item.size_confidence})`, item.size_raw || "未知"],
                          ["数据格式", item.data_format || "-"],
                          ["托管平台", item.source_platform || "-"],
                          ["样本规模", item.sample_scale || "-"],
                          ["工况特征", item.operating_conditions || "-"],
                          ["失效/标签定义", item.failure_definition || "-"],
                          ["负责人", item.custodian || item.domain_owner || "-"],
                        ].map(([k, v]) => (
                          <div
                            key={k}
                            className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 py-2.5"
                          >
                            <div className="text-[0.7rem] font-medium text-[var(--text-muted)]">
                              {k}
                            </div>
                            <div className="mt-0.5 text-[0.78rem] font-medium text-[var(--text-primary)] break-words tabular-nums">
                              {v}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>

                    {/* Summary & Purpose */}
                    <section className="space-y-2 max-w-[70ch]">
                      <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                        数据集简介与{item.g_semantics || "用途说明"}
                      </h3>
                      <p className="text-sm leading-[1.65] text-[var(--text-secondary)]">
                        {item.summary || "暂无简介"}
                      </p>
                      {item.purpose_or_notes && (
                        <p className="text-[0.84375rem] leading-[1.65] text-[var(--text-secondary)]">
                          <strong className="font-semibold text-[var(--text-primary)]">
                            {item.g_semantics}：
                          </strong>
                          {item.purpose_or_notes}
                        </p>
                      )}
                    </section>

                    {/* Keywords */}
                    <section>
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                          检索关键词（点击可按词检索）
                        </h3>
                        <Button
                          variant="link"
                          size="xs"
                          onClick={() =>
                            copyText(
                              "kw",
                              [...(item.keywords_zh || []), ...(item.keywords_en || [])].join(", "),
                              "全部关键词"
                            )
                          }
                        >
                          {copiedKey === "kw" ? (
                            <>
                              <Check className="h-3 w-3" strokeWidth={1.65} /> 已复制
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" strokeWidth={1.65} /> 复制全部关键词
                            </>
                          )}
                        </Button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {(item.keywords_zh || []).map((k) => (
                          <button
                            key={`zh:${k}`}
                            type="button"
                            onClick={() => {
                              onKeywordClick(k);
                              onClose();
                            }}
                            className="rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[0.7rem] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/18 transition-colors apple-focus"
                          >
                            {k}
                          </button>
                        ))}
                        {(item.keywords_en || []).map((k) => (
                          <button
                            key={`en:${k}`}
                            type="button"
                            onClick={() => {
                              onKeywordClick(k);
                              onClose();
                            }}
                            className="rounded-full bg-[var(--surface-recessed)] px-2.5 py-0.5 text-[0.7rem] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors apple-focus"
                          >
                            {k}
                          </button>
                        ))}
                      </div>
                    </section>
                  </div>
                ) : activeTab === "profile" ? (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                        本地实测数据剖析与退化 / 波形预览
                      </h3>
                      <div className="flex flex-wrap items-center gap-2">
                        <input
                          ref={uploadInputRef}
                          type="file"
                          accept=".zip,.csv,.txt,.tsv,.dat,.mat,.h5,.hdf5,.xlsx,.pkl"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) handleUploadSample(f);
                          }}
                        />
                        <Button
                          variant="secondary"
                          size="xs"
                          disabled={busyAction !== null}
                          onClick={() => uploadInputRef.current?.click()}
                        >
                          {busyAction === "upload" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />
                          ) : (
                            <Upload className="h-3.5 w-3.5" strokeWidth={1.65} />
                          )}
                          上传本地样本剖析
                        </Button>
                        <Button
                          variant="primary"
                          size="xs"
                          disabled={busyAction !== null}
                          onClick={handleProfileDownload}
                        >
                          {busyAction === "profile" ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />
                          ) : (
                            <Download className="h-3.5 w-3.5" strokeWidth={1.65} />
                          )}
                          下载样本并剖析
                        </Button>
                      </div>
                    </div>

                    {item.verification_error && (
                      <div className="rounded-[12px] border border-[#C23B2B]/25 bg-[#C23B2B]/[0.09] px-3.5 py-2.5 text-[0.78rem] text-[#A32E20] dark:border-[#F08074]/25 dark:bg-[#F08074]/12 dark:text-[#F08074]">
                        <strong>实测提示 / 失败原因：</strong>
                        {item.verification_error}
                      </div>
                    )}

                    {previewSrc && (
                      <div className="relative group overflow-hidden rounded-[14px] border border-[var(--border-hairline)] bg-[var(--surface)]">
                        <img
                          src={previewSrc}
                          alt="数据剖析预览图"
                          className="w-full max-h-[22.5rem] object-contain p-2.5 dark-plot-img"
                        />
                        <button
                          type="button"
                          onClick={() => setLightboxOpen(true)}
                          className="absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-[#141311]/80 backdrop-blur-md px-2.5 py-1 text-[0.7rem] font-medium text-[#F5F1EB] opacity-90 hover:opacity-100 transition-opacity apple-focus"
                        >
                          <Maximize2 className="h-3 w-3" strokeWidth={1.65} />
                          放大检视
                        </button>
                      </div>
                    )}

                    {hasProfile ? (
                      <>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                          <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 py-2">
                            <div className="text-[0.7rem] text-[var(--text-muted)]">解包文件数</div>
                            <div className="text-[0.8125rem] font-semibold tabular-nums">
                              {prof.total_files ?? "-"}
                            </div>
                          </div>
                          <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 py-2">
                            <div className="text-[0.7rem] text-[var(--text-muted)]">下载体积</div>
                            <div className="text-[0.8125rem] font-semibold tabular-nums">
                              {prof.downloaded_mb != null ? `${prof.downloaded_mb} MB` : "-"}
                            </div>
                          </div>
                          <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 py-2">
                            <div className="text-[0.7rem] text-[var(--text-muted)]">绘图物理通道</div>
                            <div className="text-[0.8125rem] font-semibold truncate">
                              {prof.sample_summary?.selected_channel || "自动提取"}
                            </div>
                          </div>
                          <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 py-2">
                            <div className="text-[0.7rem] text-[var(--text-muted)]">代表样本</div>
                            <div
                              className="text-[0.78rem] font-medium truncate"
                              title={prof.representative_file || "-"}
                            >
                              {prof.representative_file || "-"}
                            </div>
                          </div>
                        </div>

                        {prof.extensions && Object.keys(prof.extensions).length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5 text-[0.7rem]">
                            <span className="text-[var(--text-muted)]">文件格式分布：</span>
                            {Object.entries(prof.extensions).map(([ext, cnt]) => (
                              <span
                                key={ext}
                                className="rounded-full bg-[var(--surface-recessed)] border border-[var(--border-hairline)] px-2.5 py-0.5 font-mono-code tabular-nums"
                              >
                                {ext}: {cnt}
                              </span>
                            ))}
                          </div>
                        )}

                        {numericStats.length > 0 && (
                          <div className="rounded-[12px] border border-[var(--border-hairline)] overflow-hidden">
                            <div className="bg-[var(--surface-recessed)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)]">
                              代表样本数值通道统计（前 {numericStats.length} 列）
                            </div>
                            <div className="overflow-x-auto">
                              <table className="w-full text-left text-[0.7rem] tabular-nums">
                                <thead className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                                  <tr>
                                    <th className="px-3 py-1.5">通道</th>
                                    <th className="px-3 py-1.5">均值</th>
                                    <th className="px-3 py-1.5">标准差</th>
                                    <th className="px-3 py-1.5">最小值</th>
                                    <th className="px-3 py-1.5">最大值</th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-[var(--border-hairline)]">
                                  {numericStats.map((st) => (
                                    <tr key={st.column}>
                                      <td className="px-3 py-1.5 font-mono-code font-medium text-[var(--text-primary)]">
                                        {st.column}
                                      </td>
                                      <td className="px-3 py-1.5 text-[var(--text-secondary)]">{st.mean}</td>
                                      <td className="px-3 py-1.5 text-[var(--text-secondary)]">{st.std}</td>
                                      <td className="px-3 py-1.5 text-[var(--text-secondary)]">{st.min}</td>
                                      <td className="px-3 py-1.5 text-[var(--text-secondary)]">{st.max}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          </div>
                        )}

                        {prof.sample_summary && (
                          <div className="space-y-1.5">
                            <button
                              type="button"
                              onClick={() => setRawJsonOpen((v) => !v)}
                              className="text-xs font-medium text-[var(--accent)] hover:underline underline-offset-2"
                            >
                              {rawJsonOpen ? "收起原始剖析 JSON" : "查看原始剖析 JSON 摘要"}
                            </button>
                            {rawJsonOpen && (
                              <pre className="max-h-56 overflow-auto rounded-[14px] border border-[var(--border-hairline)] bg-[#1E1D1B] p-3.5 text-[0.7rem] leading-relaxed text-[#F5F1EB] font-mono-code">
                                {JSON.stringify(prof.sample_summary, null, 2)}
                              </pre>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="rounded-[14px] border border-dashed border-[var(--border-hairline)] p-6 text-center text-[0.8125rem] text-[var(--text-muted)]">
                        尚未对该数据集执行本地样本下载与实测剖析。点击上方按钮即可安全下载轻量代表文件或上传本地样本并自动绘制物理信号预览图。
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="space-y-5">
                    {/* BibTeX Citation */}
                    <section>
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                          BibTeX 引用
                        </h3>
                        <Button
                          variant="link"
                          size="xs"
                          onClick={() => copyText("bib", item.bibtex || "", "BibTeX")}
                        >
                          {copiedKey === "bib" ? (
                            <>
                              <Check className="h-3 w-3" strokeWidth={1.65} /> 已复制
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" strokeWidth={1.65} /> 复制 BibTeX
                            </>
                          )}
                        </Button>
                      </div>
                      <pre className="overflow-x-auto rounded-[14px] bg-[#1E1D1B] p-3.5 text-[0.7rem] leading-relaxed text-[#F5F1EB] font-mono-code">
                        {item.bibtex || "% 暂无 BibTeX 记录"}
                      </pre>
                    </section>

                    {/* Structured External Link Cards */}
                    <section className="space-y-2">
                      <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)]">
                        全部原始链接与镜像源
                      </h3>
                      {(item.links || []).length === 0 ? (
                        <p className="text-[0.78rem] text-[var(--text-muted)]">暂无外部链接记录</p>
                      ) : (
                        <div className="space-y-2">
                          {item.links.map((lnk, idx) => (
                            <a
                              key={idx}
                              href={lnk.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="flex items-center justify-between gap-3 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)]/75 px-3.5 py-2.5 hover:border-[var(--border-strong)] hover:bg-[var(--surface-recessed)] transition-colors apple-focus"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-[0.8125rem] font-medium text-[var(--text-primary)]">
                                    {lnk.label || "官方链接"}
                                  </span>
                                  <span className="rounded-full bg-[var(--surface)] border border-[var(--border-hairline)] px-2 py-0.5 text-[0.65rem] font-mono-code text-[var(--text-muted)]">
                                    {getHostname(lnk.url)}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[0.7rem] text-[var(--text-muted)] truncate font-mono-code">
                                  {lnk.url}
                                </div>
                              </div>
                              <ExternalLink className="h-4 w-4 shrink-0 text-[var(--text-muted)]" strokeWidth={1.65} />
                            </a>
                          ))}
                        </div>
                      )}
                    </section>

                    {/* Provenance Metadata */}
                    <section>
                      <h3 className="text-[0.8125rem] font-semibold text-[var(--text-primary)] mb-2.5">
                        溯源与维护信息
                      </h3>
                      <div className="grid grid-cols-2 gap-2.5">
                        {[
                          ["分析来源", item.analysis_source || "-"],
                          ["原表负责人", item.custodian || item.domain_owner || "-"],
                          ["数据集 Slug", item.slug || "-"],
                          [
                            "最近更新",
                            item.updated_at ? item.updated_at.slice(0, 19).replace("T", " ") : "-",
                          ],
                        ].map(([k, v]) => (
                          <div
                            key={k}
                            className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 py-2"
                          >
                            <div className="text-[0.7rem] text-[var(--text-muted)]">{k}</div>
                            <div className="mt-0.5 text-xs font-medium text-[var(--text-primary)] break-all font-mono-code">
                              {v}
                            </div>
                          </div>
                        ))}
                      </div>
                    </section>
                  </div>
                )}
              </div>

              {/* Sticky Footer when Editing */}
              {editing && (
                <div className="flex items-center justify-end gap-2 border-t border-[var(--border-hairline)] bg-[var(--surface)] px-6 py-3 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => attemptGuardedAction(() => setEditing(false))}
                  >
                    取消
                  </Button>
                  <Button
                    type="submit"
                    form="inspectorEditForm"
                    variant="primary"
                    size="sm"
                    disabled={busyAction === "save"}
                  >
                    {busyAction === "save" ? "保存中..." : "保存修改"}
                  </Button>
                </div>
              )}
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Lightbox Modal for High-Res Waveform Inspection */}
      <Dialog open={lightboxOpen && Boolean(previewSrc)} onOpenChange={setLightboxOpen}>
        <DialogContent maxWidthClass="max-w-5xl">
          <div className="px-5 py-3.5 pr-14 border-b border-[var(--border-hairline)]">
            <DialogTitle className="text-[1.125rem]">{item?.name} · 实测剖析预览</DialogTitle>
          </div>
          <div className="bg-[var(--surface)] p-4 flex items-center justify-center">
            {previewSrc && (
              <img
                src={previewSrc}
                alt="放大波形预览图"
                className="max-h-[76vh] w-auto object-contain dark-plot-img"
              />
            )}
          </div>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation AlertDialog */}
      <AlertDialog open={deleteConfirmOpen} onOpenChange={setDeleteConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogTitle>确认删除该数据集？</AlertDialogTitle>
          <AlertDialogDescription>
            即将从知识库移除「{item?.name}」及其关联链接与全文检索索引，此操作不可撤销。
          </AlertDialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialogCancel>取消</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>确认删除</AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>

      {/* Unsaved Edit Guard AlertDialog */}
      <AlertDialog
        open={discardConfirmAction !== null}
        onOpenChange={(open) => {
          if (!open) setDiscardConfirmAction(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>放弃未保存的编辑？</AlertDialogTitle>
          <AlertDialogDescription>
            当前表单有尚未保存的修改，直接离开将会丢失这些更改。
          </AlertDialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <AlertDialogCancel>继续编辑</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const fn = discardConfirmAction;
                setDiscardConfirmAction(null);
                setEditing(false);
                if (fn) fn();
              }}
            >
              放弃修改
            </AlertDialogAction>
          </div>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
