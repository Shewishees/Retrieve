import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Lock, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  CustodianAvatar,
  DomainIcon,
  FacetOptionIcon,
} from "@/components/ui/phm-icons";
import {
  FACET_META,
  domainBadgeMeta,
  getAllowedRtfsForDomains,
  getAllowedSetForDomains,
  getEffectiveDomains,
  getOriginTag,
  getRtfLabel,
  isTaskCompatibleWithRtf,
} from "@/lib/facets";
import { cn } from "@/lib/utils";
import type { DatasetFilters, FacetMeta, FacetsMap } from "@/types/dataset";

interface FacetSidebarProps {
  facets: FacetsMap;
  facetMeta?: FacetMeta;
  filters: DatasetFilters;
  onToggleFacet: (
    key: keyof Pick<
      DatasetFilters,
      "domain" | "run_to_failure" | "task" | "signal" | "size_tier" | "verification_status" | "custodian"
    >,
    val: string,
    checked: boolean
  ) => void;
  onResetAll: () => void;
  hasActiveFilters: boolean;
}

const COMPACT_LIMIT = 6;

export function FacetSidebar({
  facets,
  facetMeta,
  filters,
  onToggleFacet,
  onResetAll,
  hasActiveFilters,
}: FacetSidebarProps) {
  const effectiveDomains = getEffectiveDomains(filters, facetMeta);
  const selectedRtfs = filters.run_to_failure;
  const rtfMap = facetMeta?.rtf_labels_by_domain || {};
  const signalMap = facetMeta?.signal_by_domain || {};
  const taskMap = facetMeta?.task_by_domain || {};
  const taskAllowedRtf = facetMeta?.task_allowed_rtf || {};
  const custDomains = facetMeta?.custodian_domains || {};

  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>({});
  const [expandedLists, setExpandedLists] = useState<Record<string, boolean>>({});

  const toggleGroupCollapse = (key: string) => {
    setCollapsedGroups((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const toggleListMore = (key: string) => {
    setExpandedLists((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const renderFacetGroup = (meta: (typeof FACET_META)[number], collapsible = true) => {
    const counts = facets[meta.key] || {};
    const selectedArr = filters[meta.key] || [];
    let entries = Object.entries(counts);

    if (meta.key === "signal") {
      const { allowed, hasKnown } = getAllowedSetForDomains(effectiveDomains, signalMap);
      entries = entries.filter(([val, cnt]) => {
        const okDom = !hasKnown || allowed.has(val);
        return (okDom && cnt > 0) || selectedArr.includes(val);
      });
    } else if (meta.key === "task") {
      const { allowed, hasKnown } = getAllowedSetForDomains(effectiveDomains, taskMap);
      entries = entries.filter(([val, cnt]) => {
        const okDom = !hasKnown || allowed.has(val);
        const okRtf = isTaskCompatibleWithRtf(val, selectedRtfs, taskAllowedRtf);
        return (okDom && okRtf && cnt > 0) || selectedArr.includes(val);
      });
    } else if (meta.key === "run_to_failure") {
      const { allowed, hasKnown } = getAllowedRtfsForDomains(effectiveDomains, rtfMap);
      entries = entries.filter(([val, cnt]) => {
        const okDom = !hasKnown || allowed.has(val);
        return (okDom && cnt > 0) || selectedArr.includes(val);
      });
    }

    entries.sort((a, b) => b[1] - a[1]);

    if (entries.length === 0) {
      if (meta.tier === 2) {
        return (
          <div key={meta.key} className="py-1.5 px-1">
            <div className="text-xs font-medium text-[var(--text-secondary)]">
              {meta.title}
            </div>
            <p className="mt-0.5 text-[0.7rem] text-[var(--text-muted)]">
              当前领域与退化形态下暂无可选{meta.title}。
            </p>
          </div>
        );
      }
      return null;
    }

    const isCollapsed = collapsible && Boolean(collapsedGroups[meta.key]);
    const showAll = Boolean(expandedLists[meta.key]);
    const hasMore = entries.length > COMPACT_LIMIT;
    const visibleEntries = showAll ? entries : entries.slice(0, COMPACT_LIMIT);

    return (
      <div key={meta.key} className="py-1">
        <button
          type="button"
          onClick={() => collapsible && toggleGroupCollapse(meta.key)}
          className={cn(
            "flex w-full items-center justify-between text-left px-1 py-1 text-xs font-semibold text-[var(--text-primary)]",
            collapsible ? "cursor-pointer" : "cursor-default"
          )}
        >
          <span className="flex items-center gap-1.5">
            <span>{meta.title}</span>
            {selectedArr.length > 0 && (
              <span className="inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[0.65rem] font-semibold text-white dark:text-[#141311] tabular-nums">
                {selectedArr.length}
              </span>
            )}
          </span>
          {collapsible && (
            <ChevronDown
              className={cn(
                "h-3.5 w-3.5 text-[var(--text-muted)] transition-transform duration-150",
                isCollapsed && "-rotate-90"
              )}
              strokeWidth={1.65}
            />
          )}
        </button>

        {!isCollapsed && (
          <div className="mt-1 flex flex-col gap-0.5">
            {visibleEntries.map(([val, cnt]) => {
              const label =
                meta.key === "run_to_failure"
                  ? getRtfLabel(val, effectiveDomains, facetMeta)
                  : (meta.labels && meta.labels[val]) || val;
              const isChecked = selectedArr.includes(val);
              const isZero = cnt === 0 && !isChecked;

              let miniTag = "";
              if (meta.key === "signal") {
                miniTag = getOriginTag(val, effectiveDomains, signalMap);
              } else if (meta.key === "task") {
                miniTag = getOriginTag(val, effectiveDomains, taskMap);
              } else if (meta.key === "custodian" && custDomains[val]) {
                miniTag = custDomains[val];
              }

              const domIconClass = meta.key === "domain" ? domainBadgeMeta(val).iconClass : "";

              return (
                <label
                  key={val}
                  className={cn(
                    "group flex cursor-pointer items-center justify-between gap-1.5 rounded-[8px] px-1.5 py-1 text-xs transition-colors duration-150 select-none",
                    isChecked
                      ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                      : "text-[var(--text-secondary)] hover:bg-[var(--surface-hover)] hover:text-[var(--text-primary)]",
                    isZero && "opacity-45"
                  )}
                >
                  <span className="flex items-center gap-1.5 min-w-0">
                    <Checkbox
                      checked={isChecked}
                      onCheckedChange={(chk) => onToggleFacet(meta.key, val, chk === true)}
                    />
                    {meta.key === "domain" ? (
                      <DomainIcon
                        domain={val}
                        className={cn("h-4 w-4 shrink-0", domIconClass)}
                      />
                    ) : meta.key === "custodian" ? (
                      <CustodianAvatar
                        name={val}
                        className={cn(
                          isChecked &&
                            "border-[var(--accent)]/40 bg-[var(--accent)]/15 text-[var(--accent)]"
                        )}
                      />
                    ) : (
                      <FacetOptionIcon
                        facetKey={meta.key}
                        value={val}
                        className={cn(
                          "h-4 w-4 shrink-0 transition-colors",
                          isChecked
                            ? "text-[var(--accent)]"
                            : "text-[var(--text-muted)] group-hover:text-[var(--text-secondary)]"
                        )}
                      />
                    )}
                    <span className="truncate">{label}</span>
                    {miniTag && (
                      <span className="shrink-0 rounded-[5px] bg-[var(--surface-recessed)] px-1.5 py-0 text-[0.65rem] font-medium text-[var(--text-muted)]">
                        {miniTag}
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-1.5 py-0 text-[0.65rem] font-medium tabular-nums",
                      isChecked
                        ? "bg-[var(--accent)]/15 text-[var(--accent)]"
                        : "bg-[var(--surface-recessed)] text-[var(--text-muted)]"
                    )}
                  >
                    {cnt}
                  </span>
                </label>
              );
            })}

            {hasMore && (
              <button
                type="button"
                onClick={() => toggleListMore(meta.key)}
                className="mt-1 px-1.5 py-0.5 text-left text-[0.7rem] font-medium text-[var(--accent)] hover:underline underline-offset-2"
              >
                {showAll ? "收起部分" : `展开更多 (+${entries.length - COMPACT_LIMIT})`}
              </button>
            )}

            {meta.key === "task" &&
              selectedRtfs.includes("no") &&
              selectedRtfs.length === 1 && (
                <div className="mt-1.5 rounded-[10px] border border-[#E6C2A3] bg-[#FCEBD9] px-2.5 py-1.5 text-[0.65rem] leading-snug text-[#8C3B00] dark:border-[#EB9256]/25 dark:bg-[#EB9256]/12 dark:text-[#F2B484]">
                  已限定非全寿命：已自动屏蔽 RUL预测 / 退化建模等互斥任务
                </div>
              )}
          </div>
        )}
      </div>
    );
  };

  const tier1Meta = FACET_META.filter((m) => m.tier === 1);
  const tier2Meta = FACET_META.filter((m) => m.tier === 2);
  const tier3Meta = FACET_META.filter((m) => m.tier === 3);

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between px-1">
        <h2 className="text-[0.8125rem] font-semibold tracking-[-0.01em] text-[var(--text-primary)]">
          多维智能筛选
        </h2>
        {hasActiveFilters && (
          <Button variant="link" size="xs" onClick={onResetAll} className="gap-1 text-[0.7rem]">
            <RotateCcw className="h-3 w-3" strokeWidth={1.65} />
            重置全部
          </Button>
        )}
      </div>

      {/* Tier 1: Domain (Always Expanded) */}
      <div className="space-y-1">
        <div className="px-1 text-[0.65rem] font-semibold tracking-[0.03em] text-[var(--text-muted)]">
          核心入口 · 选择领域
        </div>
        {tier1Meta.map((m) => renderFacetGroup(m, false))}
      </div>

      {/* Tier 2: Compact single-line lock banner when no domain, smooth expand when unlocked */}
      <div className="border-t border-[var(--border-hairline)] pt-2.5">
        <AnimatePresence initial={false} mode="wait">
          {effectiveDomains.length === 0 ? (
            <motion.div
              key="locked-guidance"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.15 }}
              className="flex items-center gap-1.5 rounded-[10px] border border-dashed border-[var(--border-strong)] bg-[var(--surface-recessed)]/75 px-2.5 py-2 text-[0.68rem] text-[var(--text-muted)]"
            >
              <Lock className="h-3 w-3 shrink-0 text-[var(--text-muted)]" strokeWidth={1.65} />
              <span className="leading-none whitespace-nowrap">
                选上方领域解锁退化形态 / 任务 / 信号
              </span>
            </motion.div>
          ) : (
            <motion.div
              key="unlocked-tier2"
              initial={{ opacity: 0, height: 0 }}
              animate={{ opacity: 1, height: "auto" }}
              exit={{ opacity: 0, height: 0 }}
              transition={{ type: "spring", bounce: 0, duration: 0.28 }}
              className="space-y-2 overflow-hidden"
            >
              <div className="px-1 text-[0.65rem] font-semibold tracking-[0.03em] text-[var(--text-muted)]">
                领域管辖标签（{effectiveDomains.join(" / ")}）
              </div>
              {tier2Meta.map((m) => renderFacetGroup(m, true))}
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Tier 3: Engineering Attributes & Custodians (Immediately visible above the fold) */}
      <div className="border-t border-[var(--border-hairline)] pt-2.5 space-y-2">
        <div className="px-1 text-[0.65rem] font-semibold tracking-[0.03em] text-[var(--text-muted)]">
          工程属性与归属
        </div>
        {tier3Meta.map((m) => renderFacetGroup(m, true))}
      </div>
    </div>
  );
}
