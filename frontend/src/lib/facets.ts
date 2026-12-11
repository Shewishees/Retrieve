import type { DatasetFilters, DatasetItem, FacetMeta, SortOption } from "@/types/dataset";

export const INITIAL_FILTERS: DatasetFilters = {
  q: "",
  exact: false,
  domain: [],
  task: [],
  signal: [],
  run_to_failure: [],
  size_tier: [],
  verification_status: [],
  custodian: [],
  sort_by: "default",
};

export interface FacetGroupConfig {
  key: keyof Pick<
    DatasetFilters,
    "domain" | "run_to_failure" | "task" | "signal" | "size_tier" | "verification_status" | "custodian"
  >;
  tier: 1 | 2 | 3;
  title: string;
  labels?: Record<string, string>;
}

export const FACET_META: FacetGroupConfig[] = [
  { key: "domain", tier: 1, title: "数据集领域" },
  {
    key: "run_to_failure",
    tier: 2,
    title: "数据退化 / 采集形态",
    labels: {
      yes: "全寿命退化 (Run-to-Failure)",
      partial: "部分退化 / 现场演化",
      no: "非全寿命（工况测试/故障快照/系统辨识）",
      unknown: "未知",
    },
  },
  { key: "task", tier: 2, title: "PHM 任务类型" },
  { key: "signal", tier: 2, title: "物理信号模态" },
  {
    key: "size_tier",
    tier: 3,
    title: "体积规模",
    labels: {
      light: "轻量 (<50 MB)",
      medium: "中等 (50MB–1GB)",
      large: "大型 (1–10 GB)",
      xlarge: "超大型 (>10 GB)",
      unknown: "未知大小",
    },
  },
  {
    key: "verification_status",
    tier: 3,
    title: "实测剖析状态",
    labels: {
      profiled: "实测已剖析",
      downloaded: "已下载",
      metadata_only: "仅元数据",
      failed: "下载/剖析受阻",
    },
  },
  { key: "custodian", tier: 3, title: "原表负责人" },
];

export const TIER_HEADERS: Record<1 | 2 | 3, string> = {
  1: "核心入口 · 选择领域",
  2: "领域管辖标签",
  3: "工程属性与归属",
};

export const FILTER_LABELS: Record<string, string> = {
  q: "关键词",
  domain: "领域",
  custodian: "负责人",
  run_to_failure: "退化形态",
  task: "任务",
  signal: "信号",
  size_tier: "体积",
  verification_status: "状态",
};

export const QUICK_SEARCH_CHIPS = [
  { query: "承轴", label: "承轴", hint: "同义词 → 轴承" },
  { query: "磷酸铁锂", label: "磷酸铁锂 / LFP" },
  { query: "剩余寿命", label: "剩余寿命 / RUL" },
  { query: "C-MAPSS", label: "C-MAPSS" },
  { query: "变转速", label: "变转速" },
  { query: "EIS", label: "EIS 阻抗" },
  { query: "FEMTO", label: "FEMTO / PRONOSTIA" },
];

export function getEffectiveDomains(
  filters: DatasetFilters,
  facetMeta?: FacetMeta
): string[] {
  const custDomains = facetMeta?.custodian_domains || {};
  const fromDom = filters.domain || [];
  const fromCust = (filters.custodian || [])
    .map((c) => custDomains[c])
    .filter(Boolean);
  return Array.from(new Set([...fromDom, ...fromCust]));
}

export function getAllowedSetForDomains(
  domains: string[],
  domainMap: Record<string, string[]>
) {
  const allowed = new Set<string>();
  let hasKnown = false;
  domains.forEach((d) => {
    if (domainMap[d]) {
      hasKnown = true;
      domainMap[d].forEach((v) => allowed.add(v));
    }
  });
  return { allowed, hasKnown };
}

export function isTaskCompatibleWithRtf(
  taskName: string,
  selectedRtfs: string[],
  taskAllowedRtf: Record<string, string[]>
) {
  if (!selectedRtfs.length) return true;
  const reqRtfs = taskAllowedRtf[taskName];
  if (!reqRtfs) return true;
  return selectedRtfs.some((r) => reqRtfs.includes(r));
}

export function getAllowedRtfsForDomains(
  domains: string[],
  rtfMap: Record<string, Record<string, string>>
) {
  const allowed = new Set<string>();
  let hasKnown = false;
  domains.forEach((d) => {
    if (rtfMap[d]) {
      hasKnown = true;
      Object.keys(rtfMap[d]).forEach((k) => allowed.add(k));
    }
  });
  return { allowed, hasKnown };
}

export function getRtfLabel(
  val: string,
  effectiveDomains: string[],
  facetMeta?: FacetMeta
): string {
  const rtfMap = facetMeta?.rtf_labels_by_domain || {};
  if (effectiveDomains.length === 1) {
    const domLabel = rtfMap[effectiveDomains[0]]?.[val];
    if (domLabel) return domLabel;
  }
  const genericMeta = FACET_META.find((m) => m.key === "run_to_failure");
  return (genericMeta?.labels && genericMeta.labels[val]) || val;
}

export function getOriginTag(
  val: string,
  effectiveDomains: string[],
  domainMap: Record<string, string[]>
): string {
  if (effectiveDomains.length < 2) return "";
  const matched = effectiveDomains.filter((d) => (domainMap[d] || []).includes(val));
  if (matched.length === effectiveDomains.length && matched.length > 1) return "共享";
  if (matched.length === 1) return matched[0];
  return "";
}

export function pruneInvalidFilters(
  filters: DatasetFilters,
  facetMeta?: FacetMeta
): { nextFilters: DatasetFilters; pruned: boolean } {
  const next: DatasetFilters = {
    ...filters,
    domain: [...filters.domain],
    task: [...filters.task],
    signal: [...filters.signal],
    run_to_failure: [...filters.run_to_failure],
    size_tier: [...filters.size_tier],
    verification_status: [...filters.verification_status],
    custodian: [...filters.custodian],
  };

  const effDomains = getEffectiveDomains(next, facetMeta);
  const rtfMap = facetMeta?.rtf_labels_by_domain || {};
  const signalMap = facetMeta?.signal_by_domain || {};
  const taskMap = facetMeta?.task_by_domain || {};
  const taskAllowedRtf = facetMeta?.task_allowed_rtf || {};
  const custDomains = facetMeta?.custodian_domains || {};
  const selectedDomains = next.domain;
  let pruned = false;

  if (!effDomains.length) {
    if (next.run_to_failure.length) {
      next.run_to_failure = [];
      pruned = true;
    }
    if (next.signal.length) {
      next.signal = [];
      pruned = true;
    }
    if (next.task.length) {
      next.task = [];
      pruned = true;
    }
  } else {
    const { allowed: allowedRtfs, hasKnown: hasKnownRtfDom } = getAllowedRtfsForDomains(
      effDomains,
      rtfMap
    );
    if (hasKnownRtfDom && next.run_to_failure.length) {
      const keptRtf = next.run_to_failure.filter((r) => allowedRtfs.has(r));
      if (keptRtf.length !== next.run_to_failure.length) {
        next.run_to_failure = keptRtf;
        pruned = true;
      }
    }

    const selectedRtfs = next.run_to_failure;

    const { allowed: allowedSignals, hasKnown: hasKnownSigDom } = getAllowedSetForDomains(
      effDomains,
      signalMap
    );
    if (hasKnownSigDom && next.signal.length) {
      const keptSig = next.signal.filter((s) => allowedSignals.has(s));
      if (keptSig.length !== next.signal.length) {
        next.signal = keptSig;
        pruned = true;
      }
    }

    const { allowed: allowedTasks, hasKnown: hasKnownTaskDom } = getAllowedSetForDomains(
      effDomains,
      taskMap
    );
    if (next.task.length) {
      const keptTask = next.task.filter((t) => {
        const okDom = !hasKnownTaskDom || allowedTasks.has(t);
        const okRtf = isTaskCompatibleWithRtf(t, selectedRtfs, taskAllowedRtf);
        return okDom && okRtf;
      });
      if (keptTask.length !== next.task.length) {
        next.task = keptTask;
        pruned = true;
      }
    }

    if (selectedDomains.length && next.custodian.length) {
      const keptCust = next.custodian.filter((c) => {
        const cd = custDomains[c];
        return !cd || selectedDomains.includes(cd);
      });
      if (keptCust.length !== next.custodian.length) {
        next.custodian = keptCust;
        pruned = true;
      }
    }
  }

  return { nextFilters: next, pruned };
}

export function domainBadgeMeta(domain: string) {
  if (domain.includes("电池")) {
    return {
      dotClass: "bg-[#57B374] dark:bg-[#7DD497]",
      iconClass: "text-[#3F945B] dark:text-[#7DD497]",
      badgeClass:
        "bg-[#E5F4EA] text-[#1B5730] border-[#C3E6CE] dark:bg-[#7DD497]/14 dark:text-[#88DBA0] dark:border-[#7DD497]/24",
      chartColor: "#57B374",
    };
  }
  if (domain.includes("发动")) {
    return {
      dotClass: "bg-[#6E92DE] dark:bg-[#8AA9EC]",
      iconClass: "text-[#4B72C6] dark:text-[#8AA9EC]",
      badgeClass:
        "bg-[#E7EEFC] text-[#233B70] border-[#CBD9F6] dark:bg-[#8AA9EC]/14 dark:text-[#A8C1F5] dark:border-[#8AA9EC]/24",
      chartColor: "#6E92DE",
    };
  }
  if (domain.includes("轴")) {
    return {
      dotClass: "bg-[#DFB23B] dark:bg-[#F5D56E]",
      iconClass: "text-[#B98B19] dark:text-[#F5D56E]",
      badgeClass:
        "bg-[#FCF2CC] text-[#754D00] border-[#EFE09D] dark:bg-[#F5D56E]/14 dark:text-[#F5D56E] dark:border-[#F5D56E]/24",
      chartColor: "#DFB23B",
    };
  }
  return {
    dotClass: "bg-[#A98F7A] dark:bg-[#D6C5B6]",
    iconClass: "text-[#8C725E] dark:text-[#D6C5B6]",
    badgeClass:
      "bg-[#EFE7E0] text-[#5C493C] border-[#DFD3C8] dark:bg-[#D6C5B6]/14 dark:text-[#D6C5B6] dark:border-[#D6C5B6]/24",
    chartColor: "#A98F7A",
  };
}

export type RtfTone = "yes" | "no" | "partial" | "unknown";

export function rtfBadgeMeta(
  rtf: string,
  domain = ""
): { label: string; tone: RtfTone; badgeClass: string } {
  const toneStyles: Record<RtfTone, string> = {
    yes: "bg-[#E5F4EA] text-[#1B5730] border-[#C3E6CE] dark:bg-[#7DD497]/14 dark:text-[#88DBA0] dark:border-[#7DD497]/24",
    partial:
      "bg-[#FCEBD9] text-[#8C3B00] border-[#E6C2A3] dark:bg-[#EB9256]/14 dark:text-[#F2B484] dark:border-[#EB9256]/25",
    no: "bg-[#F4EFEA] text-[#4A4743] border-[#E8E3DC] dark:bg-[#FCF9F7]/[0.08] dark:text-[#C8C1B8] dark:border-[#FCF9F7]/12",
    unknown:
      "bg-[#F4EFEA]/70 text-[#78736C] border-[#E8E3DC] dark:bg-[#FCF9F7]/[0.05] dark:text-[#938C84] dark:border-[#FCF9F7]/10",
  };

  const tone: RtfTone =
    rtf === "yes" || rtf === "no" || rtf === "partial" ? rtf : "unknown";

  if (domain && domain.includes("电池")) {
    const batMap: Record<RtfTone, string> = {
      yes: "全寿命老化",
      no: "短时工况/HPPC测试",
      partial: "部分老化/混合",
      unknown: "未知",
    };
    return { label: batMap[tone], tone, badgeClass: toneStyles[tone] };
  }
  if (domain && domain.includes("轴")) {
    const brgMap: Record<RtfTone, string> = {
      yes: "全寿命加速退化",
      no: "人工/定点故障",
      partial: "部分演化/耐久",
      unknown: "未知",
    };
    return { label: brgMap[tone], tone, badgeClass: toneStyles[tone] };
  }
  if (domain && domain.includes("发动")) {
    const engMap: Record<RtfTone, string> = {
      yes: "全寿命退化轨迹",
      no: "快照/诊断/辨识",
      partial: "现场演化/维修",
      unknown: "未知",
    };
    return { label: engMap[tone], tone, badgeClass: toneStyles[tone] };
  }
  const map: Record<RtfTone, string> = {
    yes: "全寿命退化",
    no: "非全寿命(测试/故障/辨识)",
    partial: "部分退化/现场演化",
    unknown: "未知",
  };
  return { label: map[tone], tone, badgeClass: toneStyles[tone] };
}

export function verificationBadgeMeta(status: string) {
  if (status === "profiled") {
    return {
      label: "实测已剖析",
      badgeClass:
        "bg-[#EDF2FC] text-[#233B70] border-[#D2DEF7] dark:bg-[#8AA9EC]/14 dark:text-[#A8C1F5] dark:border-[#8AA9EC]/24",
      kind: "profiled" as const,
    };
  }
  if (status === "downloaded") {
    return {
      label: "已下载待剖析",
      badgeClass:
        "bg-[#EFE7E0] text-[#5C493C] border-[#DFD3C8] dark:bg-[#D6C5B6]/14 dark:text-[#D6C5B6] dark:border-[#D6C5B6]/24",
      kind: "downloaded" as const,
    };
  }
  if (status === "failed") {
    return {
      label: "剖析受阻",
      badgeClass:
        "bg-[#C23B2B]/[0.09] text-[#A32E20] border-[#C23B2B]/20 dark:bg-[#F08074]/14 dark:text-[#F08074] dark:border-[#F08074]/25",
      kind: "failed" as const,
    };
  }
  return null;
}

export function countActiveFilters(filters: DatasetFilters): number {
  let n = filters.q ? 1 : 0;
  n += filters.domain.length;
  n += filters.custodian.length;
  n += filters.run_to_failure.length;
  n += filters.task.length;
  n += filters.signal.length;
  n += filters.size_tier.length;
  n += filters.verification_status.length;
  return n;
}

const RTF_ORDER: Record<string, number> = { yes: 0, partial: 1, no: 2, unknown: 3 };
const STATUS_ORDER: Record<string, number> = {
  profiled: 0,
  downloaded: 1,
  metadata_only: 2,
  failed: 3,
};

export function sortDatasetItems(items: DatasetItem[], sortBy: SortOption): DatasetItem[] {
  if (
    sortBy === "default" ||
    sortBy === "size_asc" ||
    sortBy === "size_desc" ||
    sortBy === "name" ||
    sortBy === "updated"
  ) {
    return items;
  }
  const copy = [...items];
  switch (sortBy) {
    case "name_desc":
      return copy.sort((a, b) => b.name.localeCompare(a.name, "zh-CN"));
    case "domain_asc":
      return copy.sort(
        (a, b) =>
          a.domain.localeCompare(b.domain, "zh-CN") ||
          (a.source_seq ?? 9999) - (b.source_seq ?? 9999)
      );
    case "domain_desc":
      return copy.sort(
        (a, b) =>
          b.domain.localeCompare(a.domain, "zh-CN") ||
          (a.source_seq ?? 9999) - (b.source_seq ?? 9999)
      );
    case "rtf_asc":
      return copy.sort(
        (a, b) =>
          (RTF_ORDER[a.run_to_failure] ?? 9) - (RTF_ORDER[b.run_to_failure] ?? 9) ||
          a.id - b.id
      );
    case "rtf_desc":
      return copy.sort(
        (a, b) =>
          (RTF_ORDER[b.run_to_failure] ?? 9) - (RTF_ORDER[a.run_to_failure] ?? 9) ||
          a.id - b.id
      );
    case "status_asc":
      return copy.sort(
        (a, b) =>
          (STATUS_ORDER[a.verification_status] ?? 9) -
            (STATUS_ORDER[b.verification_status] ?? 9) || a.id - b.id
      );
    case "status_desc":
      return copy.sort(
        (a, b) =>
          (STATUS_ORDER[b.verification_status] ?? 9) -
            (STATUS_ORDER[a.verification_status] ?? 9) || a.id - b.id
      );
    default:
      return items;
  }
}
