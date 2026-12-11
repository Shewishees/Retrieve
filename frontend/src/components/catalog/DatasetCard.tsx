import { useMemo } from "react";
import { ArrowUpRight, FileBarChart2, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DomainBadge, RtfBadge, VerificationBadge } from "@/components/ui/status-badges";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { InspectorTab } from "@/lib/urlState";
import { cn } from "@/lib/utils";
import type { DatasetItem } from "@/types/dataset";

interface DatasetCardProps {
  item: DatasetItem;
  isCompared: boolean;
  showThumbnails: boolean;
  onToggleCompare: (id: number, checked: boolean) => void;
  onOpenDetail: (id: number, tab?: InspectorTab) => void;
  onKeywordClick: (kw: string) => void;
}

const MAX_PILLS = 5;

export function DatasetCard({
  item,
  isCompared,
  showThumbnails,
  onToggleCompare,
  onOpenDetail,
  onKeywordClick,
}: DatasetCardProps) {
  const { visibleTags, extraTags } = useMemo(() => {
    const merged: Array<{ label: string; kind: "task" | "kw" }> = [];
    const seen = new Set<string>();
    for (const t of item.tasks || []) {
      const k = t.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push({ label: t.trim(), kind: "task" });
      }
    }
    for (const kw of [...(item.keywords_zh || []), ...(item.keywords_en || [])]) {
      const k = kw.trim().toLowerCase();
      if (k && !seen.has(k)) {
        seen.add(k);
        merged.push({ label: kw.trim(), kind: "kw" });
      }
    }
    return {
      visibleTags: merged.slice(0, MAX_PILLS),
      extraTags: merged.slice(MAX_PILLS),
    };
  }, [item.tasks, item.keywords_zh, item.keywords_en]);

  const sizeText = item.size_raw || "未知大小";
  const topReason = item.match_reasons?.[0];

  return (
    <article
      onClick={() => onOpenDetail(item.id, "overview")}
      className={cn(
        "group flex h-full cursor-pointer flex-col rounded-[18px] apple-surface overflow-hidden transition-[transform,border-color,box-shadow] duration-200 ease-out hover:-translate-y-0.5 hover:border-[var(--border-strong)] hover:shadow-[var(--shadow-float)]",
        isCompared && "ring-2 ring-[var(--accent)]/55 border-[var(--accent)]/45"
      )}
    >
      {/* Optional Waveform Preview Header Strip (toggled from toolbar) */}
      {showThumbnails && item.preview_image_path && (
        <div
          onClick={(e) => {
            e.stopPropagation();
            onOpenDetail(item.id, "profile");
          }}
          className="relative h-36 w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--surface)] p-2"
          title="点击打开实测波形剖析"
        >
          <img
            src={`${item.preview_image_path}?v=${encodeURIComponent(item.updated_at || "1")}`}
            alt={`${item.name} 实测数据剖析预览`}
            loading="lazy"
            className="h-full w-full object-contain transition-transform duration-300 group-hover:scale-[1.02] dark-plot-img"
          />
        </div>
      )}

      <div className="flex flex-1 flex-col gap-2.5 p-4 sm:p-[1.125rem]">
        {/* Top Metadata Row */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 min-w-0">
            <DomainBadge domain={item.domain} seq={item.source_seq} />
            <RtfBadge rtf={item.run_to_failure} domain={item.domain} />
            <VerificationBadge status={item.verification_status} />
          </div>

          <Tooltip>
            <TooltipTrigger asChild>
              <span
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 max-w-[9rem] truncate rounded-full bg-[var(--surface-recessed)] px-2.5 py-0.5 text-[0.7rem] font-medium text-[var(--text-secondary)] tabular-nums"
              >
                {sizeText}
              </span>
            </TooltipTrigger>
            <TooltipContent>{sizeText}</TooltipContent>
          </Tooltip>
        </div>

        {/* Title + Optional Compact Waveform Entry */}
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-[0.95rem] font-semibold leading-snug tracking-[-0.015em] text-[var(--text-display)] line-clamp-2">
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(item.id, "overview");
              }}
              className="text-left hover:text-[var(--accent)] transition-colors apple-focus rounded-[4px]"
            >
              {item.name}
            </button>
          </h3>

          {item.preview_image_path && (
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenDetail(item.id, "profile");
                  }}
                  className="shrink-0 inline-flex items-center gap-1 rounded-full border border-[#D2DEF7] bg-[#EDF2FC] px-2.5 py-0.5 text-[0.7rem] font-medium text-[#233B70] hover:border-[var(--accent)]/40 dark:border-[#8AA9EC]/24 dark:bg-[#8AA9EC]/14 dark:text-[#A8C1F5] transition-colors apple-focus"
                >
                  <FileBarChart2 className="h-3 w-3" strokeWidth={1.65} />
                  <span>实测波形</span>
                </button>
              </TooltipTrigger>
              <TooltipContent>直接查看实测数据剖析与波形图</TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Summary */}
        <p className="line-clamp-2 text-[0.84375rem] leading-relaxed text-[var(--text-secondary)]">
          {item.summary || "暂无数据集简介"}
        </p>

        {/* Purpose / Notes OR Match Reason */}
        <div className="space-y-1">
          {item.purpose_or_notes && (
            <div className="text-xs text-[var(--text-muted)] line-clamp-1">
              <span className="font-medium text-[var(--text-secondary)]">
                {item.g_semantics || "用途说明"}：
              </span>
              {item.purpose_or_notes}
            </div>
          )}
          {topReason && (
            <div className="inline-flex items-center gap-1 rounded-[8px] bg-[#E9F3EC] dark:bg-[#7DD497]/14 px-2 py-0.5 text-[0.7rem] font-medium text-[#245B37] dark:text-[#88DBA0]">
              <Sparkles className="h-3 w-3 shrink-0" strokeWidth={1.65} />
              <span>
                命中 {topReason.field} · {topReason.term}
                {topReason.via_synonym ? " (同义词)" : ""}
              </span>
            </div>
          )}
        </div>

        {/* Deduplicated Tasks & Keywords (max 5 + overflow tooltip) */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {visibleTags.map((tag) =>
            tag.kind === "task" ? (
              <span
                key={`t:${tag.label}`}
                className="inline-flex items-center rounded-full bg-[var(--surface-recessed)] px-2.5 py-0.5 text-[0.7rem] font-medium text-[var(--text-secondary)]"
              >
                {tag.label}
              </span>
            ) : (
              <button
                key={`k:${tag.label}`}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onKeywordClick(tag.label);
                }}
                className="inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2.5 py-0.5 text-[0.7rem] font-medium text-[var(--accent)] hover:bg-[var(--accent)]/18 transition-colors apple-focus"
                title={`按「${tag.label}」检索`}
              >
                {tag.label}
              </button>
            )
          )}

          {extraTags.length > 0 && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  onClick={(e) => e.stopPropagation()}
                  className="inline-flex items-center rounded-full border border-[var(--border-hairline)] px-2 py-0.5 text-[0.7rem] font-medium text-[var(--text-muted)] tabular-nums"
                >
                  +{extraTags.length}
                </span>
              </TooltipTrigger>
              <TooltipContent>
                更多标签：{extraTags.map((t) => t.label).join("、")}
              </TooltipContent>
            </Tooltip>
          )}
        </div>

        {/* Card Footer */}
        <div className="mt-auto flex items-center justify-between border-t border-[var(--border-hairline)] pt-3">
          <label
            onClick={(e) => e.stopPropagation()}
            className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] select-none"
          >
            <Checkbox
              checked={isCompared}
              onCheckedChange={(chk) => onToggleCompare(item.id, chk === true)}
            />
            <span>加入对比</span>
          </label>

          <div className="flex items-center gap-1.5">
            {item.primary_url && (
              <a
                href={item.primary_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex h-7 items-center gap-1 rounded-[10px] px-2 text-xs font-medium text-[var(--text-muted)] hover:bg-[var(--surface-recessed)] hover:text-[var(--text-primary)] transition-colors apple-focus"
              >
                <span>原链接</span>
                <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.65} />
              </a>
            )}
            <Button
              variant="secondary"
              size="xs"
              onClick={(e) => {
                e.stopPropagation();
                onOpenDetail(item.id, "overview");
              }}
            >
              查看详情
            </Button>
          </div>
        </div>
      </div>
    </article>
  );
}
