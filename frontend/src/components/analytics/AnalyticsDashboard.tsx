import { useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ArrowRight, ArrowUpRight, FileBarChart2, RotateCcw, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DomainIcon, FacetOptionIcon } from "@/components/ui/phm-icons";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { DomainBadge, RtfBadge } from "@/components/ui/status-badges";
import { domainBadgeMeta } from "@/lib/facets";
import type { InspectorTab } from "@/lib/urlState";
import { cn } from "@/lib/utils";
import type { DatasetItem } from "@/types/dataset";

export interface AnalyticsCrossFilter {
  domain?: string;
  size_tier?: string;
  task?: string;
  signal?: string;
}

interface AnalyticsDashboardProps {
  allItems: DatasetItem[];
  filteredItems: DatasetItem[];
  hasActiveCatalogFilters: boolean;
  onJumpToCatalogWithFilters: (cf: AnalyticsCrossFilter) => void;
  onOpenDetail: (id: number, tab?: InspectorTab) => void;
}

const SIZE_TIER_ORDER = ["light", "medium", "large", "xlarge", "unknown"] as const;
const SIZE_TIER_SHORT: Record<string, string> = {
  light: "轻量 <50MB",
  medium: "中等 50MB–1GB",
  large: "大型 1–10GB",
  xlarge: "超大型 >10GB",
  unknown: "未知大小",
};

const SIZE_TIER_COLORS: Record<string, string> = {
  light: "#4FA86B",
  medium: "#5580D1",
  large: "#7C6FD6",
  xlarge: "#D68344",
  unknown: "#9A938A",
};

interface ChartTooltipPayload {
  name?: string;
  value?: number;
  color?: string;
}

function EditorialChartTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: ChartTooltipPayload[];
  label?: string;
}) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-[12px] apple-float px-3 py-2 text-xs">
      {label && (
        <div className="mb-1 font-semibold text-[var(--text-primary)]">{label}</div>
      )}
      <div className="flex flex-col gap-0.5">
        {payload.map((entry, idx) => (
          <div key={idx} className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-[var(--text-secondary)]">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: entry.color || "#5580D1" }}
              />
              {entry.name}
            </span>
            <span className="font-semibold tabular-nums text-[var(--text-primary)]">
              {entry.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

function applyCrossFilter(
  items: DatasetItem[],
  cf: AnalyticsCrossFilter,
  omit?: keyof AnalyticsCrossFilter
): DatasetItem[] {
  return items.filter((it) => {
    if (omit !== "domain" && cf.domain && it.domain !== cf.domain) return false;
    if (omit !== "size_tier" && cf.size_tier && (it.size_tier || "unknown") !== cf.size_tier)
      return false;
    if (omit !== "task" && cf.task && !(it.tasks || []).includes(cf.task)) return false;
    if (omit !== "signal" && cf.signal && !(it.signals || []).includes(cf.signal)) return false;
    return true;
  });
}

export function AnalyticsDashboard({
  allItems,
  filteredItems,
  hasActiveCatalogFilters,
  onJumpToCatalogWithFilters,
  onOpenDetail,
}: AnalyticsDashboardProps) {
  const [scope, setScope] = useState<"all" | "filtered">(
    hasActiveCatalogFilters ? "filtered" : "all"
  );
  const [crossFilter, setCrossFilter] = useState<AnalyticsCrossFilter>({});
  const [galleryDomain, setGalleryDomain] = useState<string>("全部");

  const baseItems = scope === "filtered" && hasActiveCatalogFilters ? filteredItems : allItems;

  const activeItems = useMemo(
    () => applyCrossFilter(baseItems, crossFilter),
    [baseItems, crossFilter]
  );

  const domainChartItems = useMemo(
    () => applyCrossFilter(baseItems, crossFilter, "domain"),
    [baseItems, crossFilter]
  );
  const sizeChartItems = useMemo(
    () => applyCrossFilter(baseItems, crossFilter, "size_tier"),
    [baseItems, crossFilter]
  );
  const taskChartItems = useMemo(
    () => applyCrossFilter(baseItems, crossFilter, "task"),
    [baseItems, crossFilter]
  );
  const signalChartItems = useMemo(
    () => applyCrossFilter(baseItems, crossFilter, "signal"),
    [baseItems, crossFilter]
  );

  const hasCrossFilter = Boolean(
    crossFilter.domain || crossFilter.size_tier || crossFilter.task || crossFilter.signal
  );

  const toggleCrossKey = (key: keyof AnalyticsCrossFilter, value: string) => {
    setCrossFilter((prev) => ({
      ...prev,
      [key]: prev[key] === value ? undefined : value,
    }));
  };

  const stats = useMemo(() => {
    const total = activeItems.length;
    const rtfYes = activeItems.filter((i) => i.run_to_failure === "yes").length;
    const profiled = activeItems.filter((i) => i.verification_status === "profiled").length;
    const domains = new Set(activeItems.map((i) => i.domain).filter(Boolean));
    const signals = new Set(activeItems.flatMap((i) => i.signals || []));
    return {
      total,
      rtfYes,
      rtfPct: total ? Math.round((rtfYes / total) * 100) : 0,
      profiled,
      domainCount: domains.size,
      signalCount: signals.size,
    };
  }, [activeItems]);

  const domainRtfData = useMemo(() => {
    const map = new Map<
      string,
      { domain: string; yes: number; partial: number; no: number; unknown: number; total: number }
    >();
    domainChartItems.forEach((it) => {
      const dom = it.domain || "其他";
      if (!map.has(dom)) {
        map.set(dom, { domain: dom, yes: 0, partial: 0, no: 0, unknown: 0, total: 0 });
      }
      const row = map.get(dom)!;
      const rtf =
        it.run_to_failure === "yes" ||
        it.run_to_failure === "partial" ||
        it.run_to_failure === "no"
          ? it.run_to_failure
          : "unknown";
      row[rtf] += 1;
      row.total += 1;
    });
    return Array.from(map.values()).sort((a, b) => b.total - a.total);
  }, [domainChartItems]);

  const sizeTierData = useMemo(() => {
    const counts: Record<string, number> = {};
    sizeChartItems.forEach((it) => {
      const t = it.size_tier || "unknown";
      counts[t] = (counts[t] || 0) + 1;
    });
    return SIZE_TIER_ORDER.map((tier) => ({
      tier,
      name: SIZE_TIER_SHORT[tier],
      count: counts[tier] || 0,
      color: SIZE_TIER_COLORS[tier],
    })).filter((d) => d.count > 0);
  }, [sizeChartItems]);

  const { taskRankData, totalTaskCount } = useMemo(() => {
    const counts: Record<string, number> = {};
    taskChartItems.forEach((it) => {
      (it.tasks || []).forEach((t) => {
        counts[t] = (counts[t] || 0) + 1;
      });
    });
    const sorted = Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    return { taskRankData: sorted.slice(0, 8), totalTaskCount: sorted.length };
  }, [taskChartItems]);

  const { signalRankData, totalSignalCount } = useMemo(() => {
    const counts: Record<string, number> = {};
    signalChartItems.forEach((it) => {
      (it.signals || []).forEach((s) => {
        counts[s] = (counts[s] || 0) + 1;
      });
    });
    const sorted = Object.entries(counts)
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    return { signalRankData: sorted.slice(0, 8), totalSignalCount: sorted.length };
  }, [signalChartItems]);

  const profiledItems = useMemo(
    () => activeItems.filter((i) => Boolean(i.preview_image_path)),
    [activeItems]
  );

  const galleryDomains = useMemo(() => {
    const ds = Array.from(new Set(profiledItems.map((i) => i.domain)));
    return ["全部", ...ds];
  }, [profiledItems]);

  const visibleGallery = useMemo(() => {
    if (galleryDomain === "全部") return profiledItems;
    return profiledItems.filter((i) => i.domain === galleryDomain);
  }, [profiledItems, galleryDomain]);

  const crossPills: Array<{ key: keyof AnalyticsCrossFilter; label: string; value: string }> = [];
  if (crossFilter.domain)
    crossPills.push({ key: "domain", label: `领域: ${crossFilter.domain}`, value: crossFilter.domain });
  if (crossFilter.size_tier)
    crossPills.push({
      key: "size_tier",
      label: `体积: ${SIZE_TIER_SHORT[crossFilter.size_tier] || crossFilter.size_tier}`,
      value: crossFilter.size_tier,
    });
  if (crossFilter.task)
    crossPills.push({ key: "task", label: `任务: ${crossFilter.task}`, value: crossFilter.task });
  if (crossFilter.signal)
    crossPills.push({ key: "signal", label: `信号: ${crossFilter.signal}`, value: crossFilter.signal });

  return (
    <div className="mx-auto max-w-[1560px] px-4 py-6 sm:px-6 lg:px-8 sm:py-8 flex flex-col gap-10">
      {/* Top 24px Warm Linen Sand Editorial Hero Panel */}
      <section className="rounded-[24px] paper-grain bg-[#F4EFE8] dark:bg-[#F4EFE8]/[0.045] border border-[var(--border-hairline)] p-6 sm:p-8 shadow-[var(--shadow-card)]">
        <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
          <div className="lg:col-span-6 space-y-3">
            <div className="text-[0.7rem] font-semibold tracking-[0.12em] uppercase text-[var(--text-muted)]">
              PHM BENCHMARK OVERVIEW
            </div>
            <h2 className="font-editorial text-[1.625rem] sm:text-[1.875rem] text-[var(--text-display)]">
              PHM 数据集全景统计与退化图谱
            </h2>
            <p className="max-w-[54ch] text-sm leading-[1.65] text-[var(--text-secondary)]">
              点击任意图表柱条或维度胶囊，即可在当前页内进行多维交叉联动；确认候选范围后一键无损带入数据集浏览列表。
            </p>

            {hasActiveCatalogFilters && (
              <div className="pt-1">
                <SegmentedControl
                  layoutId="analytics-scope-segment"
                  size="sm"
                  value={scope}
                  onValueChange={(v) => {
                    setScope(v);
                    setCrossFilter({});
                  }}
                  options={[
                    { value: "all", label: `全库 (${allItems.length})` },
                    { value: "filtered", label: `列表当前筛选 (${filteredItems.length})` },
                  ]}
                />
              </div>
            )}
          </div>

          <div className="lg:col-span-6 grid grid-cols-2 gap-3">
            <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border-hairline)] p-4 shadow-[var(--shadow-card)]">
              <div className="text-xs font-medium text-[var(--text-muted)]">统计范围数据集</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[var(--text-display)]">
                  {stats.total}
                </span>
                <span className="text-xs text-[var(--text-muted)]">个条目</span>
              </div>
            </div>

            <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border-hairline)] p-4 shadow-[var(--shadow-card)]">
              <div className="text-xs font-medium text-[var(--text-muted)]">全寿命退化 (RTF)</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[#1B5730] dark:text-[#88DBA0]">
                  {stats.rtfYes}
                </span>
                <span className="text-xs tabular-nums text-[var(--text-muted)]">
                  占比 {stats.rtfPct}%
                </span>
              </div>
            </div>

            <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border-hairline)] p-4 shadow-[var(--shadow-card)]">
              <div className="text-xs font-medium text-[var(--text-muted)]">实测样本已剖析</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[var(--accent)]">
                  {stats.profiled}
                </span>
                <span className="text-xs text-[var(--text-muted)]">含波形/退化图</span>
              </div>
            </div>

            <div className="rounded-[16px] bg-[var(--surface)] border border-[var(--border-hairline)] p-4 shadow-[var(--shadow-card)]">
              <div className="text-xs font-medium text-[var(--text-muted)]">覆盖领域与模态</div>
              <div className="mt-1.5 flex items-baseline gap-2">
                <span className="text-[1.75rem] font-semibold tracking-[-0.02em] tabular-nums text-[var(--text-display)]">
                  {stats.domainCount}
                </span>
                <span className="text-xs tabular-nums text-[var(--text-muted)]">
                  领域 · {stats.signalCount} 种信号
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Cross-Filtering Status Bar */}
      {hasCrossFilter && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[16px] apple-surface border-[var(--accent)]/35 px-4 py-3">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-semibold text-[var(--accent)] mr-1">
              图表交叉筛选
            </span>
            {crossPills.map((p) => (
              <button
                key={p.key}
                type="button"
                onClick={() => toggleCrossKey(p.key, p.value)}
                className="inline-flex items-center gap-1 rounded-[10px] bg-[var(--accent-soft)] border border-[var(--accent)]/20 px-2.5 py-0.5 text-xs font-medium text-[var(--accent)] hover:border-[var(--accent)] apple-focus"
              >
                <FacetOptionIcon
                  facetKey={p.key}
                  value={p.value}
                  className="h-3.5 w-3.5 shrink-0"
                />
                <span>{p.label}</span>
                <X className="h-3 w-3" strokeWidth={1.65} />
              </button>
            ))}
            <Button
              variant="ghost"
              size="xs"
              onClick={() => setCrossFilter({})}
              className="gap-1 text-[var(--text-secondary)]"
            >
              <RotateCcw className="h-3 w-3" strokeWidth={1.65} />
              清空图表筛选
            </Button>
          </div>

          <Button
            variant="primary"
            size="sm"
            onClick={() => onJumpToCatalogWithFilters(crossFilter)}
            className="gap-1.5 shrink-0"
          >
            <span>在列表中查看这 {activeItems.length} 个数据集</span>
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.65} />
          </Button>
        </div>
      )}

      {/* Interactive 2x2 Cross-Filtering Charts Grid */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Chart 1: Domain x RTF */}
        <section className="rounded-[18px] apple-surface p-5 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-[0.9rem] font-semibold text-[var(--text-display)]">
                领域 × 退化采集形态分布
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                点击柱条或下方标签切换领域交叉筛选
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 text-[0.7rem] text-[var(--text-muted)]">
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#4FA86B]" /> 全寿命
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#D89E38]" /> 部分演化
              </span>
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full bg-[#9A938A]" /> 非全寿命
              </span>
            </div>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={domainRtfData}
                margin={{ top: 8, right: 12, left: -12, bottom: 4 }}
                onClick={(state) => {
                  const dom = state?.activeLabel;
                  if (typeof dom === "string" && dom) toggleCrossKey("domain", dom);
                }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="var(--border-hairline)" />
                <XAxis
                  dataKey="domain"
                  tick={{ fill: "var(--text-secondary)", fontSize: 14 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fill: "var(--text-muted)", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<EditorialChartTooltip />} cursor={{ fill: "var(--accent-soft)" }} />
                <Bar dataKey="yes" name="全寿命" stackId="a" fill="#4FA86B" animationDuration={360} className="cursor-pointer">
                  {domainRtfData.map((row) => (
                    <Cell
                      key={row.domain}
                      fillOpacity={!crossFilter.domain || crossFilter.domain === row.domain ? 1 : 0.35}
                    />
                  ))}
                </Bar>
                <Bar dataKey="partial" name="部分演化" stackId="a" fill="#D89E38" animationDuration={360} className="cursor-pointer">
                  {domainRtfData.map((row) => (
                    <Cell
                      key={row.domain}
                      fillOpacity={!crossFilter.domain || crossFilter.domain === row.domain ? 1 : 0.35}
                    />
                  ))}
                </Bar>
                <Bar dataKey="no" name="非全寿命" stackId="a" fill="#9A938A" radius={[4, 4, 0, 0]} animationDuration={360} className="cursor-pointer">
                  {domainRtfData.map((row) => (
                    <Cell
                      key={row.domain}
                      fillOpacity={!crossFilter.domain || crossFilter.domain === row.domain ? 1 : 0.35}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {domainRtfData.map((row) => {
              const selected = crossFilter.domain === row.domain;
              return (
                <button
                  key={row.domain}
                  type="button"
                  onClick={() => toggleCrossKey("domain", row.domain)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium transition-colors tabular-nums apple-focus",
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-hairline)] bg-[var(--surface-recessed)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {row.domain} ({row.total})
                </button>
              );
            })}
          </div>
        </section>

        {/* Chart 2: Size Tier */}
        <section className="rounded-[18px] apple-surface p-5 flex flex-col gap-3">
          <div>
            <h3 className="text-[0.9rem] font-semibold text-[var(--text-display)]">
              数据体积规模分布
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              点击柱条或下方标签切换体积档位交叉筛选
            </p>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={sizeTierData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border-hairline)" />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: "var(--text-muted)", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={156}
                  tick={{ fill: "var(--text-secondary)", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<EditorialChartTooltip />} cursor={{ fill: "var(--accent-soft)" }} />
                <Bar
                  dataKey="count"
                  name="数据集数"
                  radius={[0, 6, 6, 0]}
                  barSize={24}
                  animationDuration={360}
                  className="cursor-pointer"
                  onClick={(data) => {
                    if (data?.tier) toggleCrossKey("size_tier", String(data.tier));
                  }}
                >
                  {sizeTierData.map((entry) => (
                    <Cell
                      key={entry.tier}
                      fill={entry.color}
                      fillOpacity={!crossFilter.size_tier || crossFilter.size_tier === entry.tier ? 1 : 0.35}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {sizeTierData.map((entry) => {
              const selected = crossFilter.size_tier === entry.tier;
              return (
                <button
                  key={entry.tier}
                  type="button"
                  onClick={() => toggleCrossKey("size_tier", entry.tier)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium transition-colors tabular-nums apple-focus",
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-hairline)] bg-[var(--surface-recessed)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {entry.name} ({entry.count})
                </button>
              );
            })}
          </div>
        </section>

        {/* Chart 3: PHM Tasks */}
        <section className="rounded-[18px] apple-surface p-5 flex flex-col gap-3">
          <div>
            <h3 className="text-[0.9rem] font-semibold text-[var(--text-display)]">
              高频 PHM 任务类型排行
            </h3>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              展示 Top {taskRankData.length} / 共 {totalTaskCount} 种任务类型 · 点击柱条联动筛选
            </p>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={taskRankData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border-hairline)" />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: "var(--text-muted)", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={152}
                  tick={{ fill: "var(--text-secondary)", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<EditorialChartTooltip />} cursor={{ fill: "var(--accent-soft)" }} />
                <Bar
                  dataKey="count"
                  name="支持数据集"
                  radius={[0, 6, 6, 0]}
                  barSize={20}
                  animationDuration={360}
                  className="cursor-pointer"
                  onClick={(data) => {
                    if (data?.name) toggleCrossKey("task", String(data.name));
                  }}
                >
                  {taskRankData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill="#5580D1"
                      fillOpacity={!crossFilter.task || crossFilter.task === entry.name ? 1 : 0.35}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {taskRankData.map((entry) => {
              const selected = crossFilter.task === entry.name;
              return (
                <button
                  key={entry.name}
                  type="button"
                  onClick={() => toggleCrossKey("task", entry.name)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium transition-colors tabular-nums apple-focus",
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-hairline)] bg-[var(--surface-recessed)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {entry.name} ({entry.count})
                </button>
              );
            })}
          </div>
        </section>

        {/* Chart 4: Physical Signals */}
        <section className="rounded-[18px] apple-surface p-5 flex flex-col gap-3">
          <div>
            <h3 className="text-[0.9rem] font-semibold text-[var(--text-display)]">
              物理信号模态分布
            </h3>
            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              展示 Top {signalRankData.length} / 共 {totalSignalCount} 种信号模态 · 点击柱条联动筛选
            </p>
          </div>

          <div className="h-[300px] w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={signalRankData}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 6, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="var(--border-hairline)" />
                <XAxis
                  type="number"
                  allowDecimals={false}
                  tick={{ fill: "var(--text-muted)", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="name"
                  width={144}
                  tick={{ fill: "var(--text-secondary)", fontSize: 13 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip content={<EditorialChartTooltip />} cursor={{ fill: "var(--accent-soft)" }} />
                <Bar
                  dataKey="count"
                  name="覆盖数据集"
                  radius={[0, 6, 6, 0]}
                  barSize={20}
                  animationDuration={360}
                  className="cursor-pointer"
                  onClick={(data) => {
                    if (data?.name) toggleCrossKey("signal", String(data.name));
                  }}
                >
                  {signalRankData.map((entry) => (
                    <Cell
                      key={entry.name}
                      fill="#7C6FD6"
                      fillOpacity={!crossFilter.signal || crossFilter.signal === entry.name ? 1 : 0.35}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {signalRankData.map((entry) => {
              const selected = crossFilter.signal === entry.name;
              return (
                <button
                  key={entry.name}
                  type="button"
                  onClick={() => toggleCrossKey("signal", entry.name)}
                  className={cn(
                    "rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium transition-colors tabular-nums apple-focus",
                    selected
                      ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                      : "border-[var(--border-hairline)] bg-[var(--surface-recessed)]/75 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  )}
                >
                  {entry.name} ({entry.count})
                </button>
              );
            })}
          </div>
        </section>
      </div>

      {/* Bottom 24px Pale Misty Sage Waveform Gallery Panel */}
      <section className="rounded-[24px] paper-grain bg-[#EDF4EF] dark:bg-[#9BD8A9]/[0.055] border border-[var(--border-hairline)] p-6 sm:p-8 shadow-[var(--shadow-card)]">
        <div className="relative z-10">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-9 w-9 items-center justify-center rounded-[11px] bg-[var(--surface)] border border-[var(--border-hairline)] text-[var(--accent)] shadow-[var(--shadow-card)]">
                <FileBarChart2 className="h-4 w-4" strokeWidth={1.65} />
              </div>
              <div>
                <h3 className="font-editorial text-[1.3125rem] text-[var(--text-display)]">
                  实测波形与退化曲线画廊
                </h3>
                <p className="text-[0.78rem] text-[var(--text-secondary)]">
                  当前范围内有 {profiledItems.length} 个数据集已完成样本解包与物理信号可视化剖析
                </p>
              </div>
            </div>

            {galleryDomains.length > 2 && (
              <div className="flex flex-wrap items-center gap-1.5">
                {galleryDomains.map((dom) => {
                  const active = galleryDomain === dom;
                  const domIconClass = dom !== "全部" ? domainBadgeMeta(dom).iconClass : "";
                  return (
                    <button
                      key={dom}
                      type="button"
                      onClick={() => setGalleryDomain(dom)}
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors apple-focus ${
                        active
                          ? "border-[var(--cta-bg)] bg-[var(--cta-bg)] text-[var(--cta-fg)]"
                          : "border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {dom !== "全部" && (
                        <DomainIcon
                          domain={dom}
                          className={cn("h-3.5 w-3.5 shrink-0", !active && domIconClass)}
                        />
                      )}
                      {dom}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {visibleGallery.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[16px] border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/70 py-12 text-center">
              <Sparkles className="h-6 w-6 text-[var(--text-muted)]" strokeWidth={1.65} />
              <p className="mt-2 text-[0.8125rem] text-[var(--text-muted)]">
                当前交叉筛选范围内暂无实测剖析图像。可清空图表筛选或前往列表执行样本剖析。
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
              {visibleGallery.map((it) => (
                <div
                  key={it.id}
                  className="group flex flex-col overflow-hidden rounded-[16px] bg-[var(--surface)] border border-[var(--border-hairline)] shadow-[var(--shadow-card)] transition-[transform,border-color,box-shadow] duration-200 hover:-translate-y-0.5 hover:border-[var(--border-strong)]"
                >
                  <button
                    type="button"
                    onClick={() => onOpenDetail(it.id, "profile")}
                    className="relative aspect-[16/10] w-full overflow-hidden border-b border-[var(--border-hairline)] bg-[var(--surface)] apple-focus"
                  >
                    <img
                      src={`${it.preview_image_path}?v=${encodeURIComponent(it.updated_at || "1")}`}
                      alt={`${it.name} 退化曲线`}
                      loading="lazy"
                      className="h-full w-full object-contain p-2 transition-transform duration-300 group-hover:scale-[1.02] dark-plot-img"
                    />
                  </button>
                  <div className="flex flex-col gap-1.5 p-4">
                    <div className="flex items-center justify-between gap-2">
                      <DomainBadge domain={it.domain} seq={it.source_seq} />
                      <RtfBadge rtf={it.run_to_failure} domain={it.domain} />
                    </div>
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <button
                        type="button"
                        onClick={() => onOpenDetail(it.id, "profile")}
                        className="text-left text-[0.84375rem] font-semibold text-[var(--text-display)] hover:text-[var(--accent)] truncate apple-focus rounded-[4px]"
                      >
                        {it.name}
                      </button>
                      <Button
                        variant="ghost"
                        size="xs"
                        onClick={() => onOpenDetail(it.id, "profile")}
                        className="shrink-0"
                      >
                        波形剖析
                        <ArrowUpRight className="h-3 w-3" strokeWidth={1.65} />
                      </Button>
                    </div>
                    <div className="text-[0.7rem] text-[var(--text-muted)] truncate">
                      通道：{it.profile?.sample_summary?.selected_channel || "默认"} ·{" "}
                      {it.profile?.representative_file || "-"}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
