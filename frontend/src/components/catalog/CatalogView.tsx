import {
  ChevronDown,
  Download,
  FileBarChart2,
  LayoutGrid,
  RotateCcw,
  Search,
  SearchX,
  Table as TableIcon,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { FacetOptionIcon, type FacetIconKey } from "@/components/ui/phm-icons";
import { SegmentedControl } from "@/components/ui/segmented-control";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { FACET_META, FILTER_LABELS, getEffectiveDomains, getRtfLabel } from "@/lib/facets";
import type { CatalogLayoutMode, InspectorTab } from "@/lib/urlState";
import { cn } from "@/lib/utils";
import type { DatasetFilters, DatasetItem, FacetMeta, SortOption } from "@/types/dataset";
import { DatasetCard } from "./DatasetCard";
import { DatasetTable } from "./DatasetTable";

interface CatalogViewProps {
  items: DatasetItem[];
  total: number;
  totalInDb: number;
  loading: boolean;
  filters: DatasetFilters;
  facetMeta?: FacetMeta;
  layoutMode: CatalogLayoutMode;
  showThumbnails: boolean;
  onLayoutModeChange: (mode: CatalogLayoutMode) => void;
  onToggleThumbnails: () => void;
  onSortChange: (sort: SortOption) => void;
  onExportFiltered: (format: "markdown" | "csv" | "bibtex") => void;
  onClearFilterPill: (key: string, val: string) => void;
  onResetAllFilters: () => void;
  compareIds: Set<number>;
  onToggleCompare: (id: number, checked: boolean) => void;
  onOpenDetail: (id: number, tab?: InspectorTab) => void;
  onKeywordClick: (kw: string) => void;
}

export function CatalogView({
  items,
  total,
  totalInDb,
  loading,
  filters,
  facetMeta,
  layoutMode,
  showThumbnails,
  onLayoutModeChange,
  onToggleThumbnails,
  onSortChange,
  onExportFiltered,
  onClearFilterPill,
  onResetAllFilters,
  compareIds,
  onToggleCompare,
  onOpenDetail,
  onKeywordClick,
}: CatalogViewProps) {
  const effDomains = getEffectiveDomains(filters, facetMeta);
  const pills: Array<{ key: string; val: string; display: string }> = [];

  if (filters.q) {
    pills.push({
      key: "q",
      val: filters.q,
      display: filters.exact ? `${filters.q} (精确)` : filters.q,
    });
  }

  (["domain", "custodian", "run_to_failure", "task", "signal", "size_tier", "verification_status"] as const).forEach(
    (k) => {
      const meta = FACET_META.find((m) => m.key === k);
      filters[k].forEach((val) => {
        const display =
          k === "run_to_failure"
            ? getRtfLabel(val, effDomains, facetMeta)
            : (meta?.labels && meta.labels[val]) || val;
        pills.push({ key: k, val, display });
      });
    }
  );

  const dropdownSortValue =
    filters.sort_by === "default" ||
    filters.sort_by === "size_asc" ||
    filters.sort_by === "size_desc" ||
    filters.sort_by === "name" ||
    filters.sort_by === "updated"
      ? filters.sort_by
      : "custom";

  return (
    <div className="flex flex-col gap-3.5">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-[16px] apple-surface px-4 py-2.5">
        <div className="text-[0.8125rem] text-[var(--text-secondary)]">
          共检索到{" "}
          <strong className="font-semibold text-[var(--text-primary)] tabular-nums">
            {total}
          </strong>{" "}
          / <span className="tabular-nums text-[var(--text-muted)]">{totalInDb}</span> 个数据集
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Select
            value={dropdownSortValue}
            onValueChange={(v) => {
              if (v !== "custom") onSortChange(v as SortOption);
            }}
          >
            <SelectTrigger aria-label="排序方式">
              <SelectValue placeholder="排序方式" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="default">默认排序 (领域+序号)</SelectItem>
              <SelectItem value="size_asc">体积从小到大</SelectItem>
              <SelectItem value="size_desc">体积从大到小</SelectItem>
              <SelectItem value="name">名称 A–Z</SelectItem>
              <SelectItem value="updated">最近更新</SelectItem>
              {dropdownSortValue === "custom" && (
                <SelectItem value="custom">表格列自定义排序</SelectItem>
              )}
            </SelectContent>
          </Select>

          {layoutMode === "cards" && (
            <Button
              variant={showThumbnails ? "subtle" : "ghost"}
              size="sm"
              onClick={onToggleThumbnails}
              className={cn(
                "gap-1.5",
                showThumbnails &&
                  "border border-[var(--accent)]/35 bg-[var(--accent-soft)] text-[var(--accent)]"
              )}
              title="在卡片顶部显示已剖析数据集的波形预览图"
            >
              <FileBarChart2 className="h-3.5 w-3.5" strokeWidth={1.65} />
              <span className="hidden md:inline">显示波形图</span>
            </Button>
          )}

          <SegmentedControl
            layoutId="catalog-layout-segment"
            size="sm"
            value={layoutMode}
            onValueChange={onLayoutModeChange}
            options={[
              {
                value: "cards",
                label: "卡片",
                icon: <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.65} />,
              },
              {
                value: "table",
                label: "表格",
                icon: <TableIcon className="h-3.5 w-3.5" strokeWidth={1.65} />,
              },
            ]}
          />

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="secondary" size="sm" disabled={items.length === 0}>
                <Download className="h-3.5 w-3.5" strokeWidth={1.65} />
                <span className="hidden sm:inline">导出</span>
                <ChevronDown className="h-3 w-3 opacity-65" strokeWidth={1.65} />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => onExportFiltered("markdown")}>
                导出 Markdown 列表
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onExportFiltered("csv")}>
                导出 CSV 表格
              </DropdownMenuItem>
              <DropdownMenuItem onClick={() => onExportFiltered("bibtex")}>
                导出 BibTeX 引用
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Active Filter Pills (10px radius for multi-word pills to avoid bloating) */}
      {pills.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface)]/85 px-3.5 py-2">
          <span className="text-xs font-medium text-[var(--text-muted)] mr-1">
            当前筛选
          </span>
          {pills.map((p) => (
            <button
              key={`${p.key}:${p.val}`}
              type="button"
              onClick={() => onClearFilterPill(p.key, p.val)}
              className="inline-flex items-center gap-1 rounded-[10px] bg-[var(--accent-soft)] px-2.5 py-0.5 text-xs font-medium text-[var(--accent)] hover:bg-[var(--accent)]/18 transition-colors apple-focus"
            >
              {p.key === "q" ? (
                <Search className="h-3.5 w-3.5 shrink-0" strokeWidth={1.65} />
              ) : (
                <FacetOptionIcon
                  facetKey={p.key as FacetIconKey}
                  value={p.val}
                  className="h-3.5 w-3.5 shrink-0"
                />
              )}
              <span>
                {FILTER_LABELS[p.key] || p.key}: {p.display}
              </span>
              <X className="h-3 w-3" strokeWidth={1.8} />
            </button>
          ))}
          <Button
            variant="link"
            size="xs"
            onClick={onResetAllFilters}
            className="ml-auto text-xs"
          >
            重置全部
          </Button>
        </div>
      )}

      {/* Results Area */}
      {loading && items.length === 0 ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="rounded-[18px] apple-surface p-4 sm:p-[1.125rem] flex flex-col gap-3">
              <div className="flex justify-between">
                <Skeleton className="h-5 w-28 rounded-full" />
                <Skeleton className="h-5 w-16 rounded-full" />
              </div>
              <Skeleton className="h-5 w-3/4" />
              <Skeleton className="h-10 w-full" />
              <div className="flex gap-2">
                <Skeleton className="h-5 w-16 rounded-full" />
                <Skeleton className="h-5 w-20 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="flex flex-col items-center justify-center rounded-[18px] apple-surface px-6 py-16 text-center">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface-recessed)] text-[var(--text-muted)]">
            <SearchX className="h-6 w-6" strokeWidth={1.65} />
          </div>
          <h3 className="mt-4 font-editorial text-[1.125rem] text-[var(--text-display)]">
            未找到匹配的数据集
          </h3>
          <p className="mt-1 max-w-md text-[0.84375rem] text-[var(--text-muted)]">
            当前关键词或分面组合没有匹配条目。可以尝试放宽退化形态筛选，或一键重置全部条件。
          </p>
          <Button variant="primary" size="sm" onClick={onResetAllFilters} className="mt-4">
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.65} />
            重置全部筛选
          </Button>
        </div>
      ) : layoutMode === "table" ? (
        <DatasetTable
          items={items}
          compareIds={compareIds}
          sortBy={filters.sort_by}
          onSortChange={onSortChange}
          onToggleCompare={onToggleCompare}
          onOpenDetail={onOpenDetail}
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2 2xl:grid-cols-3">
          {items.map((item) => (
            <DatasetCard
              key={item.id}
              item={item}
              isCompared={compareIds.has(item.id)}
              showThumbnails={showThumbnails}
              onToggleCompare={onToggleCompare}
              onOpenDetail={onOpenDetail}
              onKeywordClick={onKeywordClick}
            />
          ))}
        </div>
      )}
    </div>
  );
}
