import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  CheckCircle2,
  ChevronDown,
  Info,
  Loader2,
  Monitor,
  Moon,
  RefreshCw,
  Save,
  Sparkles,
  Sun,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input, Textarea } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { api } from "@/lib/api";
import type { ThemePreference } from "@/components/layout/Topbar";
import type { LlmModelOption, LlmProviderPreset, LlmSettings } from "@/types/dataset";

const FALLBACK_PRESETS: LlmProviderPreset[] = [
  { id: "deepseek", label: "DeepSeek", base_url: "https://api.deepseek.com/v1", requires_key: true },
  { id: "openai", label: "OpenAI", base_url: "https://api.openai.com/v1", requires_key: true },
  { id: "siliconflow", label: "硅基流动", base_url: "https://api.siliconflow.cn/v1", requires_key: true },
  {
    id: "dashscope",
    label: "阿里云百炼",
    base_url: "https://dashscope.aliyuncs.com/compatible-mode/v1",
    requires_key: true,
  },
  { id: "openrouter", label: "OpenRouter", base_url: "https://openrouter.ai/api/v1", requires_key: true },
  { id: "ollama", label: "本地 Ollama", base_url: "http://127.0.0.1:11434/v1", requires_key: false },
];

const LOCAL_HOST_RE = /\b(localhost|127\.0\.0\.1|0\.0\.0\.0)\b/i;

interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpdated: () => void;
  themePref: ThemePreference;
  onThemePrefChange: (pref: ThemePreference) => void;
}

export function SettingsDialog({
  open,
  onOpenChange,
  onUpdated,
  themePref,
  onThemePrefChange,
}: SettingsDialogProps) {
  const [llm, setLlm] = useState<LlmSettings | null>(null);
  const [baseUrl, setBaseUrl] = useState("");
  const [model, setModel] = useState("");
  const [apiKeyInput, setApiKeyInput] = useState("");
  const [clearKey, setClearKey] = useState(false);

  const [fetchedModels, setFetchedModels] = useState<LlmModelOption[]>([]);
  const [fetchingModels, setFetchingModels] = useState(false);
  const [modelFetchError, setModelFetchError] = useState("");
  const [urlCorrectionNote, setUrlCorrectionNote] = useState("");
  const [modelHint, setModelHint] = useState("");
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showAllModels, setShowAllModels] = useState(false);
  const [filterByQuery, setFilterByQuery] = useState(false);

  const [synonymsText, setSynonymsText] = useState("");
  const [savingLlm, setSavingLlm] = useState(false);
  const [testingLlm, setTestingLlm] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);
  const [savingSyn, setSavingSyn] = useState(false);

  const comboRef = useRef<HTMLDivElement | null>(null);
  const fetchSeqRef = useRef(0);
  const lastFetchedSigRef = useRef("");
  const modelRef = useRef(model);
  modelRef.current = model;

  const presets = llm?.presets && llm.presets.length > 0 ? llm.presets : FALLBACK_PRESETS;

  const runModelDiscovery = useCallback(
    async (
      targetUrl: string,
      opts?: { keyOverride?: string; useSavedKey?: boolean; quiet?: boolean }
    ) => {
      const trimmedUrl = targetUrl.trim();
      if (!trimmedUrl) {
        if (!opts?.quiet) {
          setModelFetchError("请先填写 API Base URL。");
        }
        return;
      }
      const seq = ++fetchSeqRef.current;
      const keyVal = (opts?.keyOverride ?? apiKeyInput).trim();
      const useSaved = opts?.useSavedKey ?? !clearKey;
      const sig = `${trimmedUrl}::${keyVal ? keyVal : useSaved && llm?.api_key_masked ? "__SAVED__" : "__NONE__"}`;
      lastFetchedSigRef.current = sig;

      setFetchingModels(true);
      if (!opts?.quiet) {
        setModelFetchError("");
      }

      try {
        const res = await api.fetchLlmModels({
          base_url: trimmedUrl,
          api_key: keyVal || null,
          use_saved_key: useSaved,
        });
        if (seq !== fetchSeqRef.current) return;

        if (res.resolved_base_url && res.corrected && res.resolved_base_url !== trimmedUrl) {
          const nextSig = `${res.resolved_base_url}::${
            keyVal ? keyVal : useSaved && llm?.api_key_masked ? "__SAVED__" : "__NONE__"
          }`;
          lastFetchedSigRef.current = nextSig;
          setBaseUrl(res.resolved_base_url);
          setUrlCorrectionNote(res.correction_note || `已自动修正为 ${res.resolved_base_url}`);
        } else if (res.correction_note) {
          setUrlCorrectionNote(res.correction_note);
        } else {
          setUrlCorrectionNote("");
        }

        if (!res.ok) {
          setFetchedModels([]);
          setModelFetchError(res.message || "获取模型列表失败。");
          return;
        }

        setFetchedModels(res.models);
        setModelFetchError("");

        const currentModel = modelRef.current.trim();
        const exists = currentModel && res.models.some((m) => m.id === currentModel);
        if (!currentModel && res.recommended_model) {
          setModel(res.recommended_model);
          setModelHint(`已自动选择推荐对话模型 ${res.recommended_model}`);
        } else if (currentModel && !exists && res.recommended_model) {
          setModel(res.recommended_model);
          setModelHint(
            `原模型「${currentModel}」不在可用列表中，已自动切换为推荐模型 ${res.recommended_model}`
          );
        } else if (exists) {
          setModelHint("");
        }
      } catch (err) {
        if (seq !== fetchSeqRef.current) return;
        setFetchedModels([]);
        setModelFetchError(err instanceof Error ? err.message : String(err));
      } finally {
        if (seq === fetchSeqRef.current) {
          setFetchingModels(false);
        }
      }
    },
    [apiKeyInput, clearKey, llm?.api_key_masked]
  );

  useEffect(() => {
    if (!open) return;
    setTestResult(null);
    setApiKeyInput("");
    setClearKey(false);
    setFetchedModels([]);
    setModelFetchError("");
    setUrlCorrectionNote("");
    setModelHint("");
    setDropdownOpen(false);
    setShowAllModels(false);
    setFilterByQuery(false);
    lastFetchedSigRef.current = "";

    Promise.all([api.getLlmSettings(), api.getSynonyms()])
      .then(([llmRes, synRes]) => {
        setLlm(llmRes);
        setBaseUrl(llmRes.base_url || "");
        setModel(llmRes.model || "");
        setSynonymsText((synRes.custom_groups || []).map((g) => g.join(", ")).join("\n"));
      })
      .catch((err) => {
        toast.error("读取设置失败：" + (err instanceof Error ? err.message : String(err)));
      });
  }, [open]);

  // Auto-discover models with 700ms debounce when URL and credentials/local endpoint are ready
  useEffect(() => {
    if (!open) return;
    const trimmed = baseUrl.trim();
    const isLocal = LOCAL_HOST_RE.test(trimmed);
    const looksLikeHost = trimmed.includes(".") || isLocal;
    const hasKey = Boolean(apiKeyInput.trim() || (llm?.api_key_masked && !clearKey));
    if (!trimmed || !looksLikeHost || (!hasKey && !isLocal)) return;

    const sig = `${trimmed}::${
      apiKeyInput.trim() ? apiKeyInput.trim() : hasKey ? "__SAVED__" : "__NONE__"
    }`;
    if (sig === lastFetchedSigRef.current) return;

    const timer = window.setTimeout(() => {
      runModelDiscovery(trimmed, { quiet: true });
    }, 700);
    return () => window.clearTimeout(timer);
  }, [open, baseUrl, apiKeyInput, clearKey, llm?.api_key_masked, runModelDiscovery]);

  // Close combobox dropdown on outside click
  useEffect(() => {
    if (!dropdownOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (comboRef.current && !comboRef.current.contains(e.target as Node)) {
        setDropdownOpen(false);
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [dropdownOpen]);

  const chatModels = useMemo(() => fetchedModels.filter((m) => m.is_chat), [fetchedModels]);
  const nonChatCount = fetchedModels.length - chatModels.length;

  const visibleModels = useMemo(() => {
    const baseList =
      showAllModels || chatModels.length === 0 ? fetchedModels : chatModels;
    if (!filterByQuery) return baseList;
    const q = model.trim().toLowerCase();
    if (!q) return baseList;
    const filtered = baseList.filter((m) => m.id.toLowerCase().includes(q));
    return filtered.length > 0 ? filtered : baseList;
  }, [fetchedModels, chatModels, showAllModels, filterByQuery, model]);

  const handleSelectPreset = (preset: LlmProviderPreset) => {
    setBaseUrl(preset.base_url);
    setUrlCorrectionNote("");
    setModelFetchError("");
    setModelHint("");
    setTestResult(null);
    setFetchedModels([]);
    lastFetchedSigRef.current = "";

    const hasKey = Boolean(apiKeyInput.trim() || (llm?.api_key_masked && !clearKey));
    if (hasKey || !preset.requires_key) {
      runModelDiscovery(preset.base_url);
    }
  };

  const handleSaveLlm = async (andTest = false) => {
    setSavingLlm(true);
    setTestResult(null);
    try {
      const updated = await api.saveLlmSettings({
        base_url: baseUrl.trim(),
        model: model.trim(),
        api_key: apiKeyInput.trim() ? apiKeyInput.trim() : null,
        clear_api_key: clearKey,
      });
      setLlm(updated);
      setBaseUrl(updated.base_url || "");
      if (updated.correction_note) {
        setUrlCorrectionNote(updated.correction_note);
      }
      setApiKeyInput("");
      setClearKey(false);
      toast.success("LLM 配置已写入 .env 并热重载");
      if (andTest) {
        setTestingLlm(true);
        const res = await api.testLlmSettings();
        setTestResult(res);
      }
    } catch (err) {
      toast.error("保存 LLM 配置失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSavingLlm(false);
      setTestingLlm(false);
    }
  };

  const handleTestLlm = async () => {
    setTestingLlm(true);
    setTestResult(null);
    try {
      const res = await api.testLlmSettings();
      setTestResult(res);
    } catch (err) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : String(err),
      });
    } finally {
      setTestingLlm(false);
    }
  };

  const handleSaveSynonyms = async () => {
    setSavingSyn(true);
    try {
      const groups = synonymsText
        .split(/\n/)
        .map((ln) =>
          ln
            .split(/[,，]/)
            .map((x) => x.trim())
            .filter(Boolean)
        )
        .filter((g) => g.length >= 2);
      await api.saveSynonyms(groups);
      toast.success("自定义同义词已保存");
      onUpdated();
    } catch (err) {
      toast.error("保存失败：" + (err instanceof Error ? err.message : String(err)));
    } finally {
      setSavingSyn(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent maxWidthClass="max-w-2xl">
        <DialogHeader>
          <DialogTitle>工作台外观、LLM 接口与同义词设置</DialogTitle>
          <DialogDescription>
            管理外观偏好、安全写入 .env 的 OpenAI 兼容 LLM 接口以及 PHM 自定义检索同义词
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto p-6 space-y-6 text-[var(--text-primary)]">
          {/* Theme Appearance */}
          <section className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[0.84375rem] font-semibold text-[var(--text-primary)]">
                界面外观模式
              </h3>
              <p className="text-xs text-[var(--text-muted)]">
                暖色纸感浅色与暖炭黑深色模式，自动记忆偏好
              </p>
            </div>
            <SegmentedControl
              layoutId="theme-pref-segment"
              size="sm"
              value={themePref}
              onValueChange={onThemePrefChange}
              options={[
                { value: "light", label: "浅色", icon: <Sun className="h-3.5 w-3.5" strokeWidth={1.65} /> },
                { value: "dark", label: "深色", icon: <Moon className="h-3.5 w-3.5" strokeWidth={1.65} /> },
                { value: "system", label: "跟随系统", icon: <Monitor className="h-3.5 w-3.5" strokeWidth={1.65} /> },
              ]}
            />
          </section>

          {/* In-App Safe .env LLM Config */}
          <section className="border-t border-[var(--border-hairline)] pt-5 space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-[0.84375rem] font-semibold text-[var(--text-primary)]">
                OpenAI 兼容 LLM 接口配置
              </h3>
              <span
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.7rem] font-medium ${
                  llm?.configured
                    ? "border-[#C3E6CE] bg-[#E5F4EA] text-[#1B5730] dark:border-[#7DD497]/24 dark:bg-[#7DD497]/14 dark:text-[#88DBA0]"
                    : "border-[var(--border-hairline)] bg-[var(--surface-recessed)] text-[var(--text-muted)]"
                }`}
              >
                {llm?.configured ? "已就绪 (.env 热加载)" : "未配置（使用本地规则引擎）"}
              </span>
            </div>

            <div className="flex items-start gap-2.5 rounded-[12px] border border-[#D2DEF7] bg-[#EDF2FC] px-3.5 py-2.5 text-[0.78rem] text-[#1E325C] dark:border-[#8AA9EC]/24 dark:bg-[#8AA9EC]/10 dark:text-[#C8C1B8]">
              <Info className="h-4 w-4 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.65} />
              <div>
                密钥安全约束：配置将直接写入本地 <code className="font-mono-code">.env</code> 并即时热重载，
                <strong className="text-[var(--text-primary)]">绝不写入 SQLite 数据库</strong>。
              </div>
            </div>

            {/* One-click Provider Presets */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[0.72rem] text-[var(--text-muted)] mr-0.5">快捷预设：</span>
              {presets.map((preset) => {
                const active = baseUrl.trim().replace(/\/+$/, "") === preset.base_url;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => handleSelectPreset(preset)}
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[0.72rem] font-medium transition-colors ${
                      active
                        ? "border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]"
                        : "border-[var(--border-hairline)] bg-[var(--surface-recessed)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1">
                  API Base URL
                </label>
                <Input
                  value={baseUrl}
                  onChange={(e) => {
                    setBaseUrl(e.target.value);
                    setUrlCorrectionNote("");
                  }}
                  placeholder="https://api.deepseek.com/v1"
                />
              </div>

              <div ref={comboRef} className="relative">
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs font-medium text-[var(--text-secondary)]">
                    Model 名称
                  </label>
                  <button
                    type="button"
                    disabled={fetchingModels || !baseUrl.trim()}
                    onClick={() => runModelDiscovery(baseUrl)}
                    className="inline-flex items-center gap-1 text-[0.7rem] font-medium text-[var(--accent)] hover:underline underline-offset-2 disabled:opacity-45 disabled:no-underline"
                  >
                    {fetchingModels ? (
                      <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.8} />
                    ) : (
                      <RefreshCw className="h-3 w-3" strokeWidth={1.8} />
                    )}
                    {fetchedModels.length > 0 ? "刷新模型" : "获取模型"}
                  </button>
                </div>

                <div className="relative">
                  <Input
                    value={model}
                    onFocus={() => {
                      if (fetchedModels.length > 0) {
                        setFilterByQuery(false);
                        setDropdownOpen(true);
                      }
                    }}
                    onChange={(e) => {
                      setModel(e.target.value);
                      setModelHint("");
                      setFilterByQuery(true);
                      if (fetchedModels.length > 0) {
                        setDropdownOpen(true);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape" && dropdownOpen) {
                        e.stopPropagation();
                        setDropdownOpen(false);
                      }
                    }}
                    placeholder="gpt-4o-mini / deepseek-chat"
                    className={fetchedModels.length > 0 ? "pr-8" : ""}
                  />
                  {fetchedModels.length > 0 && (
                    <button
                      type="button"
                      aria-label="展开可用模型列表"
                      onClick={() => {
                        setFilterByQuery(false);
                        setDropdownOpen((v) => !v);
                      }}
                      className="absolute right-2 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      <ChevronDown
                        className={`h-4 w-4 transition-transform ${dropdownOpen ? "rotate-180" : ""}`}
                        strokeWidth={1.65}
                      />
                    </button>
                  )}
                </div>

                {dropdownOpen && fetchedModels.length > 0 && (
                  <div className="absolute left-0 right-0 z-30 mt-1 overflow-hidden rounded-[12px] border border-[var(--border-strong)] bg-[var(--surface-elevated)] shadow-lg">
                    <div className="max-h-56 overflow-y-auto p-1">
                      {visibleModels.map((opt) => {
                        const selected = opt.id === model.trim();
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => {
                              setModel(opt.id);
                              setModelHint("");
                              setFilterByQuery(false);
                              setDropdownOpen(false);
                            }}
                            className={`flex w-full items-center justify-between gap-2 rounded-[8px] px-2.5 py-1.5 text-left text-xs transition-colors ${
                              selected
                                ? "bg-[var(--accent-soft)] text-[var(--accent)] font-medium"
                                : "text-[var(--text-primary)] hover:bg-[var(--surface-recessed)]"
                            }`}
                          >
                            <span className="truncate font-mono-code text-[0.75rem]">{opt.id}</span>
                            <span className="flex items-center gap-1 shrink-0">
                              {opt.recommended && (
                                <span className="inline-flex items-center gap-0.5 rounded-full bg-[#E5F4EA] px-1.5 py-0.5 text-[0.65rem] font-medium text-[#1B5730] dark:bg-[#7DD497]/15 dark:text-[#88DBA0]">
                                  <Sparkles className="h-2.5 w-2.5" strokeWidth={1.8} />
                                  推荐
                                </span>
                              )}
                              {!opt.is_chat && (
                                <span className="rounded-full bg-[var(--surface-recessed)] px-1.5 py-0.5 text-[0.65rem] text-[var(--text-muted)]">
                                  非对话
                                </span>
                              )}
                              {selected && <Check className="h-3.5 w-3.5" strokeWidth={2} />}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                    {nonChatCount > 0 && (
                      <div className="border-t border-[var(--border-hairline)] bg-[var(--surface-recessed)] px-2.5 py-1.5">
                        <button
                          type="button"
                          onClick={() => setShowAllModels((v) => !v)}
                          className="text-[0.7rem] font-medium text-[var(--accent)] hover:underline underline-offset-2"
                        >
                          {showAllModels
                            ? `仅显示对话模型（${chatModels.length} 个）`
                            : `显示全部 ${fetchedModels.length} 个模型（含 ${nonChatCount} 个非对话模型）`}
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            {urlCorrectionNote && (
              <div className="flex items-start gap-2 rounded-[10px] border border-[#D2DEF7] bg-[#EDF2FC]/80 px-3 py-1.5 text-[0.75rem] text-[#1E325C] dark:border-[#8AA9EC]/24 dark:bg-[#8AA9EC]/10 dark:text-[#C8C1B8]">
                <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[var(--accent)]" strokeWidth={1.65} />
                <span>{urlCorrectionNote}</span>
              </div>
            )}

            {modelHint && (
              <div className="flex items-start gap-2 rounded-[10px] border border-[#C3E6CE] bg-[#E5F4EA]/85 px-3 py-1.5 text-[0.75rem] text-[#1B5730] dark:border-[#7DD497]/24 dark:bg-[#7DD497]/12 dark:text-[#88DBA0]">
                <Sparkles className="h-3.5 w-3.5 shrink-0 mt-0.5" strokeWidth={1.65} />
                <span>{modelHint}</span>
              </div>
            )}

            {modelFetchError && (
              <div className="text-[0.74rem] text-[#9A5B13] dark:text-[#F0B865]">
                模型自动解析提示：{modelFetchError}
              </div>
            )}

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[var(--text-secondary)]">
                  API Key（当前：{llm?.api_key_masked || "未设置"}）
                </label>
                {llm?.api_key_masked && (
                  <button
                    type="button"
                    onClick={() => {
                      setClearKey((v) => !v);
                      setApiKeyInput("");
                    }}
                    className="text-[0.7rem] font-medium text-[#A32E20] dark:text-[#F08074] hover:underline underline-offset-2"
                  >
                    {clearKey ? "取消清空" : "清空已保存 Key"}
                  </button>
                )}
              </div>
              <Input
                type="password"
                autoComplete="new-password"
                disabled={clearKey}
                value={apiKeyInput}
                onChange={(e) => setApiKeyInput(e.target.value)}
                placeholder={
                  clearKey
                    ? "保存后将清除当前 API Key"
                    : llm?.api_key_masked
                      ? "留空则保留现有 API Key，输入新值可覆盖"
                      : "sk-..."
                }
              />
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="primary"
                size="sm"
                onClick={() => handleSaveLlm(true)}
                disabled={savingLlm || testingLlm}
              >
                {(savingLlm || testingLlm) && <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.65} />}
                保存并测试连通性
              </Button>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleSaveLlm(false)}
                disabled={savingLlm || testingLlm}
              >
                <Save className="h-3.5 w-3.5" strokeWidth={1.65} />
                仅保存配置
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleTestLlm}
                disabled={savingLlm || testingLlm}
              >
                测试当前连通性
              </Button>
            </div>

            {testResult && (
              <div
                className={`inline-flex items-center gap-1.5 rounded-[10px] border px-3 py-1.5 text-[0.78rem] font-medium ${
                  testResult.ok
                    ? "border-[#C3E6CE] bg-[#E5F4EA] text-[#1B5730] dark:border-[#7DD497]/24 dark:bg-[#7DD497]/14 dark:text-[#88DBA0]"
                    : "border-[#C23B2B]/25 bg-[#C23B2B]/[0.09] text-[#A32E20] dark:border-[#F08074]/25 dark:bg-[#F08074]/12 dark:text-[#F08074]"
                }`}
              >
                {testResult.ok ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0" strokeWidth={1.65} />
                ) : (
                  <XCircle className="h-4 w-4 shrink-0" strokeWidth={1.65} />
                )}
                <span>{testResult.message}</span>
              </div>
            )}
          </section>

          {/* Custom Synonyms */}
          <section className="border-t border-[var(--border-hairline)] pt-5 space-y-2.5">
            <h3 className="text-[0.84375rem] font-semibold text-[var(--text-primary)]">
              自定义 PHM 检索同义词组
            </h3>
            <p className="text-xs text-[var(--text-muted)]">
              每行一组同义词，使用逗号分隔（例如：<code className="font-mono-code">极耳, tab, 焊接缺陷</code>
              ）。系统已内置 30+ 组 PHM 常用中英同义词。
            </p>
            <Textarea
              rows={4}
              value={synonymsText}
              onChange={(e) => setSynonymsText(e.target.value)}
              placeholder="极耳, tab, 焊接缺陷"
              className="font-mono-code text-[0.78rem]"
            />
            <div>
              <Button variant="primary" size="sm" onClick={handleSaveSynonyms} disabled={savingSyn}>
                {savingSyn ? "保存中..." : "保存自定义同义词"}
              </Button>
            </div>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  );
}
