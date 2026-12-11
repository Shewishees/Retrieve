import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DomainBadge, RtfBadge, VerificationBadge } from "@/components/ui/status-badges";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import type { InspectorTab } from "@/lib/urlState";
import { cn } from "@/lib/utils";
import type { DatasetItem, SortOption } from "@/types/dataset";

interface DatasetTableProps {
  items: DatasetItem[];
  compareIds: Set<number>;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
  onToggleCompare: (id: number, checked: boolean) => void;
  onOpenDetail: (id: number, tab?: InspectorTab) => void;
}

type SortableColumn = "domain" | "name" | "rtf" | "size" | "status";

const COLUMN_SORT_CYCLE: Record<SortableColumn, [SortOption, SortOption]> = {
  domain: ["domain_asc", "domain_desc"],
  name: ["name", "name_desc"],
  rtf: ["rtf_asc", "rtf_desc"],
  size: ["size_asc", "size_desc"],
  status: ["status_asc", "status_desc"],
};

function SortHeader({
  label,
  col,
  sortBy,
  onSortChange,
}: {
  label: string;
  col: SortableColumn;
  sortBy: SortOption;
  onSortChange: (sort: SortOption) => void;
}) {
  const [asc, desc] = COLUMN_SORT_CYCLE[col];
  const isAsc = sortBy === asc;
  const isDesc = sortBy === desc;
  const active = isAsc || isDesc;

  const handleClick = () => {
    if (!isAsc && !isDesc) onSortChange(asc);
    else if (isAsc) onSortChange(desc);
    else onSortChange("default");
  };

  return (
    <button
      type="button"
      onClick={handleClick}
      className={cn(
        "inline-flex items-center gap-1 font-semibold transition-colors apple-focus rounded-[4px]",
        active ? "text-[var(--accent)]" : "text-inherit hover:text-[var(--text-primary)]"
      )}
      title={`按${label}排序`}
    >
      <span>{label}</span>
      {isAsc ? (
        <ArrowUp className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.8} />
      ) : isDesc ? (
        <ArrowDown className="h-3 w-3 text-[var(--accent)]" strokeWidth={1.8} />
      ) : (
        <ArrowUpDown className="h-3 w-3 opacity-45" strokeWidth={1.65} />
      )}
    </button>
  );
}

export function DatasetTable({
  items,
  compareIds,
  sortBy,
  onSortChange,
  onToggleCompare,
  onOpenDetail,
}: DatasetTableProps) {
  return (
    <div className="rounded-[18px] apple-surface overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-[var(--border-hairline)] bg-[var(--surface-recessed)] text-[0.7rem] font-semibold text-[var(--text-muted)]">
              <th className="w-10 px-2 py-2.5 text-center whitespace-nowrap">对比</th>
              <th className="px-2 py-2.5 whitespace-nowrap">
                <SortHeader label="领域" col="domain" sortBy={sortBy} onSortChange={onSortChange} />
              </th>
              <th className="px-2 py-2.5 w-[22%]">
                <SortHeader label="数据集名称" col="name" sortBy={sortBy} onSortChange={onSortChange} />
              </th>
              <th className="px-2 py-2.5 w-[16%]">PHM 任务</th>
              <th className="px-2 py-2.5 whitespace-nowrap">
                <SortHeader label="退化形态" col="rtf" sortBy={sortBy} onSortChange={onSortChange} />
              </th>
              <th className="px-2 py-2.5 whitespace-nowrap">
                <SortHeader label="体积 (原文)" col="size" sortBy={sortBy} onSortChange={onSortChange} />
              </th>
              <th className="px-2 py-2.5 w-[15%]">物理信号模态</th>
              <th className="px-2 py-2.5 whitespace-nowrap">
                <SortHeader label="实测状态" col="status" sortBy={sortBy} onSortChange={onSortChange} />
              </th>
              <th className="px-2 py-2.5 text-right whitespace-nowrap">操作</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[var(--border-hairline)]">
            {items.map((it) => {
              const checked = compareIds.has(it.id);
              const taskText = (it.tasks || []).join(" / ") || "-";
              const signalText = (it.signals || []).join("、") || "-";
              const sizeText = it.size_raw || "未知";
              return (
                <tr
                  key={it.id}
                  onClick={() => onOpenDetail(it.id, "overview")}
                  className="cursor-pointer transition-colors hover:bg-[var(--surface-hover)]"
                >
                  <td
                    className="px-2 py-2.5 text-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Checkbox
                      checked={checked}
                      onCheckedChange={(chk) => onToggleCompare(it.id, chk === true)}
                      aria-label={`勾选对比 ${it.name}`}
                    />
                  </td>
                  <td className="px-2 py-2.5 whitespace-nowrap">
                    <DomainBadge domain={it.domain} seq={it.source_seq} />
                  </td>
                  <td className="px-2 py-2.5 max-w-[12rem]">
                    <div className="font-semibold text-[var(--text-primary)] line-clamp-2">
                      {it.name}
                    </div>
                  </td>
                  <td className="px-2 py-2.5 text-[var(--text-secondary)] max-w-[9rem]">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="line-clamp-2">{taskText}</span>
                      </TooltipTrigger>
                      {taskText !== "-" && <TooltipContent>{taskText}</TooltipContent>}
                    </Tooltip>
                  </td>
                  <td className="px-2 py-2.5 whitespace-nowrap">
                    <RtfBadge rtf={it.run_to_failure} domain={it.domain} />
                  </td>
                  <td className="px-2 py-2.5 whitespace-nowrap tabular-nums text-[var(--text-secondary)] max-w-[6.5rem] truncate">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="block truncate">{sizeText}</span>
                      </TooltipTrigger>
                      <TooltipContent>{sizeText}</TooltipContent>
                    </Tooltip>
                  </td>
                  <td className="px-2 py-2.5 text-[var(--text-secondary)] max-w-[8.5rem]">
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <span className="line-clamp-2">
                          {(it.signals || []).slice(0, 3).join("、") || "-"}
                        </span>
                      </TooltipTrigger>
                      {signalText !== "-" && <TooltipContent>{signalText}</TooltipContent>}
                    </Tooltip>
                  </td>
                  <td className="px-2 py-2.5 whitespace-nowrap">
                    {it.verification_status === "profiled" ? (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onOpenDetail(it.id, "profile");
                        }}
                        className="apple-focus rounded-full"
                        title="点击查看实测波形剖析"
                      >
                        <VerificationBadge status={it.verification_status} />
                      </button>
                    ) : (
                      <>
                        <VerificationBadge status={it.verification_status} />
                        {it.verification_status === "metadata_only" && (
                          <span className="text-[0.7rem] text-[var(--text-muted)]">仅元数据</span>
                        )}
                      </>
                    )}
                  </td>
                  <td
                    className="px-2 py-2.5 text-right whitespace-nowrap"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Button
                      variant="ghost"
                      size="xs"
                      onClick={() => onOpenDetail(it.id, "overview")}
                    >
                      详情
                    </Button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
