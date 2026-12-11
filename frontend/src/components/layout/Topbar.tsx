import * as React from "react";
import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3,
  Clock,
  Database,
  GitCompareArrows,
  Moon,
  Plus,
  Search,
  Settings,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { QUICK_SEARCH_CHIPS } from "@/lib/facets";
import type { AppViewMode } from "@/lib/urlState";
import { cn } from "@/lib/utils";

export type ThemePreference = "light" | "dark" | "system";

const RECENT_SEARCH_KEY = "phm-recent-searches";

function loadRecentSearches(): string[] {
  try {
    const raw = localStorage.getItem(RECENT_SEARCH_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((x): x is string => typeof x === "string" && x.trim().length > 0).slice(0, 5)
      : [];
  } catch {
    return [];
  }
}

function saveRecentSearches(list: string[]) {
  try {
    localStorage.setItem(RECENT_SEARCH_KEY, JSON.stringify(list.slice(0, 5)));
  } catch {
    // ignore storage quota errors
  }
}

interface TopbarProps {
  activeView: AppViewMode;
  onViewChange: (v: AppViewMode) => void;
  searchInput: string;
  onSearchInputChange: (val: string) => void;
  onSubmitSearch: (val: string) => void;
  onClearSearch: () => void;
  exactMatch: boolean;
  onToggleExactMatch: () => void;
  synonymHints: string[];
  compareCount: number;
  onOpenCompare: () => void;
  onOpenIngest: () => void;
  onOpenSettings: () => void;
  isDark: boolean;
  onToggleTheme: () => void;
  onToggleMobileSidebar?: () => void;
  activeFilterCount: number;
  searchRef: React.RefObject<HTMLInputElement | null>;
  spotlightOpen: boolean;
  onSpotlightOpenChange: (open: boolean) => void;
}

export function Topbar({
  activeView,
  onViewChange,
  searchInput,
  onSearchInputChange,
  onSubmitSearch,
  onClearSearch,
  exactMatch,
  onToggleExactMatch,
  synonymHints,
  compareCount,
  onOpenCompare,
  onOpenIngest,
  onOpenSettings,
  isDark,
  onToggleTheme,
  onToggleMobileSidebar,
  activeFilterCount,
  searchRef,
  spotlightOpen,
  onSpotlightOpenChange,
}: TopbarProps) {
  const [recentSearches, setRecentSearches] = useState<string[]>(loadRecentSearches);
  const [activeIdx, setActiveIdx] = useState<number>(-1);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  const suggestions = useMemo(() => {
    const list: Array<{ type: "recent" | "hot"; query: string; label: string; hint?: string }> = [];
    const seen = new Set<string>();
    for (const r of recentSearches) {
      if (!seen.has(r)) {
        seen.add(r);
        list.push({ type: "recent", query: r, label: r });
      }
    }
    for (const chip of QUICK_SEARCH_CHIPS) {
      if (!seen.has(chip.query)) {
        seen.add(chip.query);
        list.push({ type: "hot", query: chip.query, label: chip.label, hint: chip.hint });
      }
    }
    return list;
  }, [recentSearches]);

  useEffect(() => {
    if (!spotlightOpen) {
      setActiveIdx(-1);
      return;
    }
    const onPointerDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        onSpotlightOpenChange(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, [spotlightOpen, onSpotlightOpenChange]);

  const recordAndSubmit = (val: string) => {
    const trimmed = val.trim();
    if (trimmed) {
      const next = [trimmed, ...recentSearches.filter((x) => x !== trimmed)].slice(0, 5);
      setRecentSearches(next);
      saveRecentSearches(next);
    }
    onSubmitSearch(trimmed);
    onSpotlightOpenChange(false);
    searchRef.current?.blur();
  };

  const removeRecent = (term: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = recentSearches.filter((x) => x !== term);
    setRecentSearches(next);
    saveRecentSearches(next);
  };

  const clearRecents = () => {
    setRecentSearches([]);
    saveRecentSearches([]);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      if (!spotlightOpen) onSpotlightOpenChange(true);
      e.preventDefault();
      setActiveIdx((prev) => (suggestions.length ? (prev + 1) % suggestions.length : -1));
    } else if (e.key === "ArrowUp") {
      if (!spotlightOpen) onSpotlightOpenChange(true);
      e.preventDefault();
      setActiveIdx((prev) =>
        suggestions.length ? (prev <= 0 ? suggestions.length - 1 : prev - 1) : -1
      );
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (spotlightOpen && activeIdx >= 0 && suggestions[activeIdx]) {
        recordAndSubmit(suggestions[activeIdx].query);
      } else {
        recordAndSubmit(searchInput);
      }
    } else if (e.key === "Escape") {
      e.stopPropagation();
      onSpotlightOpenChange(false);
      searchRef.current?.blur();
    }
  };

  return (
    <header className="sticky top-0 z-30 pt-3 pb-2 bg-gradient-to-b from-[var(--canvas)] via-[var(--canvas)]/92 to-transparent">
      <div
        className={cn(
          "mx-auto px-4 sm:px-6 lg:px-8",
          activeView === "analytics" ? "max-w-[1560px]" : "max-w-[1680px]"
        )}
      >
        <div className="flex flex-wrap md:flex-nowrap md:h-14 items-center gap-2 sm:gap-2.5 md:gap-3 rounded-[20px] md:rounded-full apple-chrome border border-[var(--border-hairline)] shadow-[var(--shadow-float)] px-3 py-2 md:py-0 md:px-4">
          {/* Brand & Mobile Facets Toggle */}
          <div className="flex items-center gap-2 shrink-0">
            {activeView === "catalog" && onToggleMobileSidebar && (
              <Button
                variant="secondary"
                size="icon"
                onClick={onToggleMobileSidebar}
                className="lg:hidden relative"
                aria-label="打开多维筛选"
              >
                <SlidersHorizontal className="h-4 w-4" strokeWidth={1.65} />
                {activeFilterCount > 0 && (
                  <span className="absolute -right-1 -top-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-[var(--accent)] px-1 text-[0.65rem] font-semibold text-white tabular-nums">
                    {activeFilterCount}
                  </span>
                )}
              </Button>
            )}

            <div className="flex items-center gap-2">
              <div
                className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--cta-bg)] text-[var(--cta-fg)] shadow-[0_1px_4px_rgba(20,19,17,0.18)]"
                aria-hidden="true"
              >
                <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2">
                  <path d="M3 12h3.2l2.3-6 3.5 12 2.8-8 2.2 2H21" strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              </div>
              <div className="hidden sm:block">
                <h1 className="font-editorial text-base leading-tight text-[var(--text-display)]">
                  PHM-DataWiki
                </h1>
                <p className="hidden 2xl:block text-[0.65rem] text-[var(--text-muted)] leading-tight">
                  性能退化预测可视化数据库
                </p>
              </div>
            </div>
          </div>

          {/* View Mode Segmented Control */}
          <div className="shrink-0">
            <SegmentedControl
              layoutId="main-view-segment"
              size="sm"
              value={activeView}
              onValueChange={onViewChange}
              options={[
                {
                  value: "catalog",
                  label: (
                    <>
                      <span className="hidden md:inline">数据集</span>
                      <span>浏览</span>
                    </>
                  ),
                  icon: <Database className="h-3.5 w-3.5" strokeWidth={1.65} />,
                },
                {
                  value: "analytics",
                  label: (
                    <>
                      <span className="md:hidden">全景</span>
                      <span className="hidden md:inline">全景可视化</span>
                    </>
                  ),
                  icon: <BarChart3 className="h-3.5 w-3.5" strokeWidth={1.65} />,
                },
              ]}
            />
          </div>

          {/* Spotlight Search Box + Dropdown Panel (wraps cleanly onto full row on <768px mobile) */}
          <div ref={wrapRef} className="relative order-last md:order-none w-full md:w-auto md:flex-1 md:min-w-[12rem] md:max-w-[36rem]">
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-muted)]"
              strokeWidth={1.65}
            />
            <input
              ref={searchRef}
              id="searchInput"
              type="search"
              value={searchInput}
              onFocus={() => onSpotlightOpenChange(true)}
              onChange={(e) => {
                onSearchInputChange(e.target.value);
                if (!spotlightOpen) onSpotlightOpenChange(true);
              }}
              onKeyDown={handleKeyDown}
              placeholder="搜索数据集、关键词、别名或工况（如：承轴、LFP、C-MAPSS）..."
              aria-label="Spotlight 全局检索"
              aria-expanded={spotlightOpen}
              className="h-9 w-full rounded-full border border-[var(--border-hairline)] bg-[var(--surface-recessed)] pl-9 pr-20 text-[0.8125rem] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] transition-colors duration-150 focus:bg-[var(--surface)] apple-focus [&::-webkit-search-cancel-button]:hidden"
            />

            <div className="absolute right-2.5 top-1/2 -translate-y-1/2 flex items-center gap-1">
              {exactMatch && (
                <span className="hidden md:inline-flex items-center rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-[0.65rem] font-semibold text-[var(--accent)]">
                  精确
                </span>
              )}
              {searchInput ? (
                <button
                  type="button"
                  onClick={() => {
                    onClearSearch();
                    searchRef.current?.focus();
                  }}
                  aria-label="清空检索"
                  className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-[#141311]/10 dark:bg-[#FCF9F7]/15 text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                >
                  <X className="h-3 w-3" strokeWidth={1.85} />
                </button>
              ) : (
                <kbd className="hidden sm:inline-flex items-center rounded-full border border-[var(--border-hairline)] bg-[var(--surface)] px-2 py-0.5 text-[0.65rem] font-medium text-[var(--text-muted)]">
                  Ctrl K
                </kbd>
              )}
            </div>

            {/* Spotlight Focus Panel */}
            <AnimatePresence>
              {spotlightOpen && (
                <motion.div
                  initial={{ opacity: 0, y: -4, scale: 0.99 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -4, scale: 0.99 }}
                  transition={{ duration: 0.14, ease: "easeOut" }}
                  className="absolute left-0 right-0 top-[calc(100%+0.625rem)] z-50 rounded-[18px] apple-float p-3.5 space-y-3"
                >
                  {/* Synonym Expansion Feedback */}
                  {(synonymHints.length > 0 || exactMatch) && searchInput.trim() && (
                    <div className="rounded-[12px] border border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-3 py-2.5 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-[0.7rem] font-medium text-[var(--text-secondary)]">
                          <Sparkles className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.65} />
                          {exactMatch ? "已开启：仅精确匹配原词" : "同义词已自动扩展"}
                        </span>
                        <button
                          type="button"
                          onClick={onToggleExactMatch}
                          className="text-[0.7rem] font-medium text-[var(--accent)] hover:underline underline-offset-2"
                        >
                          {exactMatch ? "恢复同义词扩展" : "仅精确匹配原词"}
                        </button>
                      </div>
                      {!exactMatch && synonymHints.length > 0 && (
                        <div className="flex flex-wrap gap-1">
                          {synonymHints.slice(0, 8).map((hint) => (
                            <span
                              key={hint}
                              className="inline-flex items-center rounded-full bg-[var(--surface)] border border-[var(--border-hairline)] px-2.5 py-0.5 text-[0.7rem] text-[var(--text-secondary)]"
                            >
                              {hint}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {/* Recent Searches */}
                  {recentSearches.length > 0 && (
                    <div>
                      <div className="flex items-center justify-between px-1 mb-1.5">
                        <span className="text-[0.7rem] font-semibold text-[var(--text-muted)]">
                          最近检索
                        </span>
                        <button
                          type="button"
                          onClick={clearRecents}
                          className="inline-flex items-center gap-1 text-[0.7rem] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        >
                          <Trash2 className="h-3 w-3" strokeWidth={1.65} />
                          清空
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {recentSearches.map((term) => {
                          const idx = suggestions.findIndex(
                            (s) => s.type === "recent" && s.query === term
                          );
                          const highlighted = idx === activeIdx;
                          return (
                            <div
                              key={term}
                              className={cn(
                                "inline-flex items-center gap-1 rounded-full border pl-2.5 pr-1 py-0.5 text-xs transition-colors",
                                highlighted
                                  ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                  : "border-[var(--border-hairline)] bg-[var(--surface-recessed)] text-[var(--text-primary)] hover:border-[var(--border-strong)]"
                              )}
                            >
                              <button
                                type="button"
                                onClick={() => recordAndSubmit(term)}
                                className="inline-flex items-center gap-1 font-medium"
                              >
                                <Clock className="h-3 w-3 text-[var(--text-muted)]" strokeWidth={1.65} />
                                <span>{term}</span>
                              </button>
                              <button
                                type="button"
                                onClick={(e) => removeRecent(term, e)}
                                aria-label={`移除最近检索 ${term}`}
                                className="rounded-full p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                              >
                                <X className="h-3 w-3" strokeWidth={1.65} />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Hot Chips */}
                  <div>
                    <div className="px-1 mb-1.5 text-[0.7rem] font-semibold text-[var(--text-muted)]">
                      热门检索推荐（↑/↓ 选择，Enter 检索）
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {QUICK_SEARCH_CHIPS.map((chip) => {
                        const idx = suggestions.findIndex(
                          (s) => s.type === "hot" && s.query === chip.query
                        );
                        const highlighted = idx === activeIdx || searchInput.trim() === chip.query;
                        return (
                          <button
                            key={chip.query}
                            type="button"
                            onClick={() => recordAndSubmit(chip.query)}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition-colors",
                              highlighted
                                ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                                : "border-[var(--border-hairline)] bg-[var(--surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                            )}
                          >
                            <span>{chip.label}</span>
                            {chip.hint && (
                              <span className="text-[0.7rem] text-[var(--text-muted)]">
                                ({chip.hint})
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          {/* Right Actions */}
          <div className="ml-auto flex items-center gap-1 sm:gap-2 shrink-0">
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenIngest}
              aria-label="收录数据集"
              className="px-2.5 sm:px-3.5"
            >
              <Plus className="h-3.5 w-3.5" strokeWidth={1.85} />
              <span className="hidden sm:inline">收录数据集</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenCompare}
              aria-label={`对比 (${compareCount})`}
              className={cn(
                "px-2 sm:px-3",
                compareCount > 0 && "border-[var(--accent)]/40 text-[var(--accent)]"
              )}
            >
              <GitCompareArrows className="h-3.5 w-3.5" strokeWidth={1.65} />
              <span className="hidden md:inline">对比</span>
              <span
                className={cn(
                  "ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[0.7rem] font-semibold tabular-nums",
                  compareCount > 0
                    ? "bg-[var(--accent)] text-white dark:text-[#141311]"
                    : "bg-[var(--surface-recessed)] text-[var(--text-muted)]"
                )}
              >
                {compareCount}
              </span>
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleTheme}
              aria-label={isDark ? "切换浅色模式" : "切换深色模式"}
              title={isDark ? "切换浅色模式" : "切换深色模式"}
            >
              {isDark ? (
                <Sun className="h-4 w-4" strokeWidth={1.65} />
              ) : (
                <Moon className="h-4 w-4" strokeWidth={1.65} />
              )}
            </Button>

            <Button
              variant="ghost"
              size="icon"
              onClick={onOpenSettings}
              aria-label="设置"
              title="外观、LLM 接口与同义词设置"
            >
              <Settings className="h-4 w-4" strokeWidth={1.65} />
            </Button>
          </div>
        </div>
      </div>
    </header>
  );
}
