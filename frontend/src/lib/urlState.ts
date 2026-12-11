import type { DatasetFilters, SortOption } from "@/types/dataset";
import { INITIAL_FILTERS } from "@/lib/facets";

export type AppViewMode = "catalog" | "analytics";
export type CatalogLayoutMode = "cards" | "table";
export type InspectorTab = "overview" | "profile" | "citation";

export interface UrlWorkspaceState {
  view: AppViewMode;
  layout: CatalogLayoutMode;
  showThumbs: boolean;
  detailId: number | null;
  detailTab: InspectorTab;
  filters: DatasetFilters;
}

const VALID_SORTS = new Set<SortOption>([
  "default",
  "size_asc",
  "size_desc",
  "name",
  "name_desc",
  "updated",
  "domain_asc",
  "domain_desc",
  "rtf_asc",
  "rtf_desc",
  "status_asc",
  "status_desc",
]);

function splitCsv(val: string | null): string[] {
  if (!val) return [];
  return val
    .split(",")
    .map((x) => x.trim())
    .filter(Boolean);
}

export function parseUrlState(search = window.location.search): UrlWorkspaceState {
  const sp = new URLSearchParams(search);
  const view: AppViewMode = sp.get("view") === "analytics" ? "analytics" : "catalog";
  const layout: CatalogLayoutMode = sp.get("layout") === "table" ? "table" : "cards";
  const showThumbs = sp.get("thumbs") === "1";

  const rawDetail = sp.get("detail");
  const parsedDetail = rawDetail ? Number(rawDetail) : NaN;
  const detailId = Number.isInteger(parsedDetail) && parsedDetail > 0 ? parsedDetail : null;

  const rawTab = sp.get("tab");
  const detailTab: InspectorTab =
    rawTab === "profile" || rawTab === "citation" ? rawTab : "overview";

  const rawSort = (sp.get("sort") || "default") as SortOption;
  const sort_by: SortOption = VALID_SORTS.has(rawSort) ? rawSort : "default";

  const filters: DatasetFilters = {
    ...INITIAL_FILTERS,
    q: (sp.get("q") || "").trim(),
    exact: sp.get("exact") === "1",
    domain: splitCsv(sp.get("domain")),
    run_to_failure: splitCsv(sp.get("rtf")),
    task: splitCsv(sp.get("task")),
    signal: splitCsv(sp.get("signal")),
    size_tier: splitCsv(sp.get("size")),
    verification_status: splitCsv(sp.get("status")),
    custodian: splitCsv(sp.get("custodian")),
    sort_by,
  };

  return { view, layout, showThumbs, detailId, detailTab, filters };
}

export function serializeUrlState(state: UrlWorkspaceState): string {
  const sp = new URLSearchParams();
  if (state.view !== "catalog") sp.set("view", state.view);
  if (state.filters.q) sp.set("q", state.filters.q);
  if (state.filters.exact) sp.set("exact", "1");
  if (state.filters.domain.length) sp.set("domain", state.filters.domain.join(","));
  if (state.filters.run_to_failure.length) sp.set("rtf", state.filters.run_to_failure.join(","));
  if (state.filters.task.length) sp.set("task", state.filters.task.join(","));
  if (state.filters.signal.length) sp.set("signal", state.filters.signal.join(","));
  if (state.filters.size_tier.length) sp.set("size", state.filters.size_tier.join(","));
  if (state.filters.verification_status.length)
    sp.set("status", state.filters.verification_status.join(","));
  if (state.filters.custodian.length) sp.set("custodian", state.filters.custodian.join(","));
  if (state.filters.sort_by !== "default") sp.set("sort", state.filters.sort_by);
  if (state.layout !== "cards") sp.set("layout", state.layout);
  if (state.showThumbs) sp.set("thumbs", "1");
  if (state.detailId !== null) {
    sp.set("detail", String(state.detailId));
    if (state.detailTab !== "overview") sp.set("tab", state.detailTab);
  }
  const qs = sp.toString();
  return qs ? `?${qs}` : window.location.pathname;
}
