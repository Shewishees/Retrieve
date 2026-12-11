import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Toaster, toast } from "sonner";
import { MotionConfig } from "motion/react";
import {
  AnalyticsDashboard,
  type AnalyticsCrossFilter,
} from "@/components/analytics/AnalyticsDashboard";
import { CatalogView } from "@/components/catalog/CatalogView";
import { CompareDialog } from "@/components/compare/CompareDialog";
import { CompareDock } from "@/components/compare/CompareDock";
import { DatasetInspectorSheet } from "@/components/detail/DatasetInspectorSheet";
import { IngestDialog } from "@/components/ingest/IngestDialog";
import { FacetSidebar } from "@/components/layout/FacetSidebar";
import { Topbar, type ThemePreference } from "@/components/layout/Topbar";
import { SettingsDialog } from "@/components/settings/SettingsDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TooltipProvider } from "@/components/ui/tooltip";
import { api } from "@/lib/api";
import {
  INITIAL_FILTERS,
  countActiveFilters,
  pruneInvalidFilters,
  sortDatasetItems,
} from "@/lib/facets";
import {
  parseUrlState,
  serializeUrlState,
  type AppViewMode,
  type CatalogLayoutMode,
  type InspectorTab,
} from "@/lib/urlState";
import { triggerBlobDownload } from "@/lib/utils";
import type {
  DatasetFilters,
  DatasetItem,
  ImportNote,
  SearchResponse,
  SortOption,
} from "@/types/dataset";

function useTheme(pref: ThemePreference) {
  const [systemDark, setSystemDark] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(prefers-color-scheme: dark)").matches
      : false
  );

  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const listener = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    mq.addEventListener("change", listener);
    return () => mq.removeEventListener("change", listener);
  }, []);

  const isDark = pref === "dark" || (pref === "system" && systemDark);

  useEffect(() => {
    document.documentElement.classList.toggle("dark", isDark);
  }, [isDark]);

  return isDark;
}

export function App() {
  const [initialUrl] = useState(() => parseUrlState());

  const [themePref, setThemePref] = useState<ThemePreference>(() => {
    const saved = localStorage.getItem("phm-theme");
    return saved === "dark" || saved === "light" || saved === "system" ? saved : "light";
  });
  const isDark = useTheme(themePref);

  const handleThemePrefChange = (pref: ThemePreference) => {
    setThemePref(pref);
    localStorage.setItem("phm-theme", pref);
  };

  const [activeView, setActiveView] = useState<AppViewMode>(initialUrl.view);
  const [layoutMode, setLayoutMode] = useState<CatalogLayoutMode>(initialUrl.layout);
  const [showThumbnails, setShowThumbnails] = useState<boolean>(initialUrl.showThumbs);
  const [filters, setFilters] = useState<DatasetFilters>(initialUrl.filters);
  const [searchInput, setSearchInput] = useState<string>(initialUrl.filters.q);
  const [detailId, setDetailId] = useState<number | null>(initialUrl.detailId);
  const [detailTab, setDetailTab] = useState<InspectorTab>(initialUrl.detailTab);

  const [searchData, setSearchData] = useState<SearchResponse | null>(null);
  const [allDbItems, setAllDbItems] = useState<DatasetItem[]>([]);
  const [notes, setNotes] = useState<ImportNote[]>([]);
  const [loading, setLoading] = useState(true);

  const [compareMap, setCompareMap] = useState<Map<number, DatasetItem>>(() => new Map());
  const [compareOpen, setCompareOpen] = useState(false);
  const [ingestOpen, setIngestOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
  const [spotlightOpen, setSpotlightOpen] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const skipNextHistorySync = useRef(false);
  const prevHistoryKeyRef = useRef<string>("");

  // Bidirectional URL Sync (pushState for view/detail transitions, replaceState for filters/tabs)
  useEffect(() => {
    const nextUrl = serializeUrlState({
      view: activeView,
      layout: layoutMode,
      showThumbs: showThumbnails,
      detailId,
      detailTab,
      filters,
    });
    if (skipNextHistorySync.current) {
      skipNextHistorySync.current = false;
      prevHistoryKeyRef.current = `${activeView}::${detailId ?? ""}`;
      return;
    }
    const curFull = window.location.search
      ? `${window.location.search}`
      : window.location.pathname;
    if (curFull === nextUrl) {
      prevHistoryKeyRef.current = `${activeView}::${detailId ?? ""}`;
      return;
    }
    const curKey = `${activeView}::${detailId ?? ""}`;
    if (prevHistoryKeyRef.current && prevHistoryKeyRef.current !== curKey) {
      window.history.pushState(null, "", nextUrl);
    } else {
      window.history.replaceState(null, "", nextUrl);
    }
    prevHistoryKeyRef.current = curKey;
  }, [activeView, layoutMode, showThumbnails, detailId, detailTab, filters]);

  useEffect(() => {
    const onPopState = () => {
      const parsed = parseUrlState(window.location.search);
      skipNextHistorySync.current = true;
      setActiveView(parsed.view);
      setLayoutMode(parsed.layout);
      setShowThumbnails(parsed.showThumbs);
      setDetailId(parsed.detailId);
      setDetailTab(parsed.detailTab);
      setFilters(parsed.filters);
      setSearchInput(parsed.filters.q);
    };
    window.addEventListener("popstate", onPopState);
    return () => window.removeEventListener("popstate", onPopState);
  }, []);

  // Global keyboard shortcuts (Cmd/Ctrl+K, [ / ] view switch, Esc)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        setSpotlightOpen(true);
        return;
      }
      const target = e.target as HTMLElement | null;
      const inEditable =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;
      if (inEditable) return;

      if (!detailId && !compareOpen && !ingestOpen && !settingsOpen) {
        if (e.key === "[") setActiveView("catalog");
        else if (e.key === "]") setActiveView("analytics");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [detailId, compareOpen, ingestOpen, settingsOpen]);

  // Debounce search text into filters.q
  useEffect(() => {
    const timer = setTimeout(() => {
      setFilters((prev) =>
        prev.q === searchInput.trim() ? prev : { ...prev, q: searchInput.trim() }
      );
    }, 180);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const fetchList = useCallback(async (f: DatasetFilters) => {
    searchAbortRef.current?.abort();
    const ctrl = new AbortController();
    searchAbortRef.current = ctrl;
    setLoading(true);
    try {
      const res = await api.searchDatasets(f, ctrl.signal);
      if (ctrl.signal.aborted) return;
      setSearchData(res);
      if (countActiveFilters(f) === 0 && f.sort_by === "default") {
        setAllDbItems(res.items || []);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") return;
      toast.error("检索失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      if (!ctrl.signal.aborted) setLoading(false);
    }
  }, []);

  const refreshFullSnapshot = useCallback(async () => {
    try {
      const res = await api.searchDatasets({ sort_by: "default" });
      setAllDbItems(res.items || []);
    } catch {
      // ignore background snapshot error
    }
  }, []);

  const fetchNotes = useCallback(async () => {
    try {
      const data = await api.getNotes();
      setNotes(data.notes || []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    fetchList(filters);
  }, [filters, fetchList]);

  useEffect(() => {
    fetchNotes();
    // Ensure allDbItems is populated even if user landed directly on a filtered URL
    if (countActiveFilters(initialUrl.filters) > 0) {
      refreshFullSnapshot();
    }
  }, [fetchNotes, refreshFullSnapshot, initialUrl.filters]);

  const refreshAll = useCallback(() => {
    fetchList(filters);
    refreshFullSnapshot();
    fetchNotes();
  }, [fetchList, refreshFullSnapshot, fetchNotes, filters]);

  const sortedItems = useMemo(
    () => sortDatasetItems(searchData?.items || [], filters.sort_by),
    [searchData?.items, filters.sort_by]
  );

  const orderedIds = useMemo(() => sortedItems.map((it) => it.id), [sortedItems]);

  const applyFilterUpdateWithUndo = (
    computeNext: (prev: DatasetFilters) => { next: DatasetFilters; pruned: boolean }
  ) => {
    setFilters((prev) => {
      const snapshot = prev;
      const { next, pruned } = computeNext(prev);
      if (pruned) {
        toast.info("已自动清除与当前领域 / 退化形态冲突的标签", {
          action: {
            label: "撤销",
            onClick: () => setFilters(snapshot),
          },
        });
      }
      return next;
    });
  };

  const handleToggleFacet = (
    key: keyof Pick<
      DatasetFilters,
      "domain" | "run_to_failure" | "task" | "signal" | "size_tier" | "verification_status" | "custodian"
    >,
    val: string,
    checked: boolean
  ) => {
    applyFilterUpdateWithUndo((prev) => {
      const cur = prev[key];
      const nextArr = checked
        ? cur.includes(val)
          ? cur
          : [...cur, val]
        : cur.filter((x) => x !== val);
      const updated = { ...prev, [key]: nextArr };
      if (key === "domain" || key === "custodian" || key === "run_to_failure") {
        const { nextFilters, pruned } = pruneInvalidFilters(updated, searchData?.facet_meta);
        return { next: nextFilters, pruned };
      }
      return { next: updated, pruned: false };
    });
  };

  const handleClearFilterPill = (key: string, val: string) => {
    if (key === "q") {
      setSearchInput("");
      setFilters((prev) => ({ ...prev, q: "", exact: false }));
      return;
    }
    applyFilterUpdateWithUndo((prev) => {
      const arr = prev[key as keyof DatasetFilters];
      if (!Array.isArray(arr)) return { next: prev, pruned: false };
      const updated = { ...prev, [key]: arr.filter((x) => x !== val) };
      if (key === "domain" || key === "custodian" || key === "run_to_failure") {
        const { nextFilters, pruned } = pruneInvalidFilters(updated, searchData?.facet_meta);
        return { next: nextFilters, pruned };
      }
      return { next: updated, pruned: false };
    });
  };

  const handleResetAll = () => {
    setSearchInput("");
    setFilters(INITIAL_FILTERS);
  };

  const handleToggleCompare = (id: number, checked: boolean) => {
    setCompareMap((prev) => {
      const next = new Map(prev);
      if (checked) {
        if (next.size >= 5) {
          toast.warning("最多同时对比 5 个数据集");
          return prev;
        }
        const found =
          sortedItems.find((x) => x.id === id) ||
          allDbItems.find((x) => x.id === id);
        if (found) {
          next.set(id, found);
        } else {
          // If triggered from inspector when list snapshot lacks item, fetch or synthesize minimal stub
          api.getDataset(id).then((ds) => {
            setCompareMap((cur) => {
              const copy = new Map(cur);
              if (copy.size < 5) copy.set(id, ds);
              return copy;
            });
          });
        }
      } else {
        next.delete(id);
      }
      return next;
    });
  };

  const handleExportFiltered = async (format: "markdown" | "csv" | "bibtex") => {
    const ids = sortedItems.map((x) => x.id);
    if (!ids.length) {
      toast.warning("当前列表为空");
      return;
    }
    const ext = format === "markdown" ? "md" : format === "csv" ? "csv" : "bib";
    try {
      const blob = await api.exportDatasets(ids, format);
      triggerBlobDownload(blob, `phm_filtered_datasets.${ext}`);
      toast.success(`已导出当前列表 (${ext.toUpperCase()})`);
    } catch (err) {
      toast.error("导出失败：" + (err instanceof Error ? err.message : String(err)));
    }
  };

  const handleOpenDetail = (id: number, tab: InspectorTab = "overview") => {
    setDetailTab(tab);
    setDetailId(id);
  };

  const handleJumpFromAnalytics = (cf: AnalyticsCrossFilter) => {
    // Ensure domain is unlocked if task or signal is selected without domain
    let domains: string[] = cf.domain ? [cf.domain] : [];
    if (!domains.length && cf.task) {
      const taskMap = searchData?.facet_meta?.task_by_domain || {};
      domains = Object.entries(taskMap)
        .filter(([, tasks]) => tasks.includes(cf.task!))
        .map(([d]) => d);
    }
    if (!domains.length && cf.signal) {
      const sigMap = searchData?.facet_meta?.signal_by_domain || {};
      domains = Object.entries(sigMap)
        .filter(([, sigs]) => sigs.includes(cf.signal!))
        .map(([d]) => d);
    }

    setSearchInput("");
    setFilters({
      ...INITIAL_FILTERS,
      domain: domains,
      size_tier: cf.size_tier ? [cf.size_tier] : [],
      task: cf.task ? [cf.task] : [],
      signal: cf.signal ? [cf.signal] : [],
    });
    setActiveView("catalog");
  };

  const compareIdsSet = useMemo(() => new Set(compareMap.keys()), [compareMap]);
  const compareItems = useMemo(() => Array.from(compareMap.values()), [compareMap]);
  const activeFilterCount = countActiveFilters(filters);

  const sidebarContent = (
    <FacetSidebar
      facets={
        searchData?.facets || {
          domain: {},
          custodian: {},
          task: {},
          signal: {},
          run_to_failure: {},
          size_tier: {},
          verification_status: {},
        }
      }
      facetMeta={searchData?.facet_meta}
      filters={filters}
      onToggleFacet={handleToggleFacet}
      onResetAll={handleResetAll}
      hasActiveFilters={activeFilterCount > 0}
    />
  );

  return (
    <MotionConfig reducedMotion="user">
      <TooltipProvider delayDuration={260}>
        <div className="min-h-screen flex flex-col bg-[var(--canvas)] text-[var(--text-primary)]">
          <Topbar
            activeView={activeView}
            onViewChange={setActiveView}
            searchInput={searchInput}
            onSearchInputChange={(val) => setSearchInput(val)}
            onSubmitSearch={(val) => {
              setSearchInput(val);
              setFilters((prev) => ({ ...prev, q: val }));
              if (activeView !== "catalog") setActiveView("catalog");
            }}
            onClearSearch={() => {
              setSearchInput("");
              setFilters((prev) => ({ ...prev, q: "", exact: false }));
            }}
            exactMatch={filters.exact}
            onToggleExactMatch={() =>
              setFilters((prev) => ({ ...prev, exact: !prev.exact }))
            }
            synonymHints={searchData?.synonym_hints || []}
            compareCount={compareMap.size}
            onOpenCompare={() => {
              if (compareMap.size < 2) {
                toast.info("请先勾选至少 2 个数据集进行横向对比");
                return;
              }
              setCompareOpen(true);
            }}
            onOpenIngest={() => setIngestOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            isDark={isDark}
            onToggleTheme={() => handleThemePrefChange(isDark ? "light" : "dark")}
            onToggleMobileSidebar={() => setMobileSidebarOpen(true)}
            activeFilterCount={activeFilterCount}
            searchRef={searchInputRef}
            spotlightOpen={spotlightOpen}
            onSpotlightOpenChange={setSpotlightOpen}
          />

          {activeView === "catalog" ? (
            <main className="mx-auto flex w-full max-w-[1680px] flex-1 gap-6 px-4 py-4 sm:px-6 lg:px-8 pb-24">
              {/* Desktop Single Warm Paper Sidebar */}
              <aside className="hidden lg:block lg:w-[15.5rem] xl:w-[17rem] shrink-0">
                <div className="sticky top-[5.25rem] max-h-[calc(100vh-6.25rem)] overflow-y-auto rounded-[18px] apple-surface p-3.5">
                  {sidebarContent}
                </div>
              </aside>

              {/* Main Catalog Results */}
              <section className="min-w-0 flex-1">
                <CatalogView
                  items={sortedItems}
                  total={searchData?.total ?? 0}
                  totalInDb={searchData?.total_in_db ?? 0}
                  loading={loading}
                  filters={filters}
                  facetMeta={searchData?.facet_meta}
                  layoutMode={layoutMode}
                  showThumbnails={showThumbnails}
                  onLayoutModeChange={setLayoutMode}
                  onToggleThumbnails={() => setShowThumbnails((v) => !v)}
                  onSortChange={(sort_by: SortOption) =>
                    setFilters((prev) => ({ ...prev, sort_by }))
                  }
                  onExportFiltered={handleExportFiltered}
                  onClearFilterPill={handleClearFilterPill}
                  onResetAllFilters={handleResetAll}
                  compareIds={compareIdsSet}
                  onToggleCompare={handleToggleCompare}
                  onOpenDetail={handleOpenDetail}
                  onKeywordClick={(kw) => {
                    setSearchInput(kw);
                    setFilters((prev) => ({ ...prev, q: kw }));
                  }}
                />
              </section>
            </main>
          ) : (
            <main className="flex-1 pb-24">
              <AnalyticsDashboard
                allItems={allDbItems.length ? allDbItems : sortedItems}
                filteredItems={sortedItems}
                hasActiveCatalogFilters={activeFilterCount > 0}
                onJumpToCatalogWithFilters={handleJumpFromAnalytics}
                onOpenDetail={handleOpenDetail}
              />
            </main>
          )}

          {/* Mobile Facet Drawer Dialog */}
          <Dialog open={mobileSidebarOpen} onOpenChange={setMobileSidebarOpen}>
            <DialogContent maxWidthClass="max-w-md">
              <DialogHeader>
                <DialogTitle>多维智能筛选</DialogTitle>
              </DialogHeader>
              <div className="flex-1 overflow-y-auto p-4">{sidebarContent}</div>
            </DialogContent>
          </Dialog>

          {/* Floating Compare Dock */}
          <CompareDock
            selectedItems={compareItems}
            onRemove={(id) => handleToggleCompare(id, false)}
            onClear={() => setCompareMap(new Map())}
            onOpenCompare={() => setCompareOpen(true)}
          />

          {/* Slide-Over Detail Inspector */}
          <DatasetInspectorSheet
            datasetId={detailId}
            activeTab={detailTab}
            onTabChange={setDetailTab}
            orderedIds={orderedIds}
            onNavigateId={(id) => setDetailId(id)}
            onClose={() => setDetailId(null)}
            onChanged={refreshAll}
            onKeywordClick={(kw) => {
              setSearchInput(kw);
              setFilters((prev) => ({ ...prev, q: kw }));
              setActiveView("catalog");
            }}
            isCompared={detailId !== null && compareIdsSet.has(detailId)}
            compareCount={compareMap.size}
            onToggleCompare={handleToggleCompare}
          />

          {/* Compare Matrix Dialog */}
          <CompareDialog
            open={compareOpen}
            onOpenChange={setCompareOpen}
            compareIds={Array.from(compareIdsSet)}
            onRemoveCompareId={(id) => handleToggleCompare(id, false)}
            onClearCompare={() => setCompareMap(new Map())}
            onOpenDetail={(id) => handleOpenDetail(id, "overview")}
          />

          {/* Ingest Workbench Dialog */}
          <IngestDialog
            open={ingestOpen}
            onOpenChange={setIngestOpen}
            onImported={(newId) => {
              refreshAll();
              if (newId) handleOpenDetail(newId, "overview");
            }}
            notes={notes}
          />

          {/* Settings Dialog */}
          <SettingsDialog
            open={settingsOpen}
            onOpenChange={setSettingsOpen}
            onUpdated={refreshAll}
            themePref={themePref}
            onThemePrefChange={handleThemePrefChange}
          />

          <Toaster
            position="bottom-right"
            theme={isDark ? "dark" : "light"}
            richColors
            closeButton
          />
        </div>
      </TooltipProvider>
    </MotionConfig>
  );
}

export default App;
