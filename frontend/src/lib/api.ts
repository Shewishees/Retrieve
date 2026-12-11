import type {
  DatasetFilters,
  DatasetItem,
  ImportNote,
  LlmModelsResponse,
  LlmSettings,
  SearchResponse,
  SynonymsResponse,
} from "@/types/dataset";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "").replace(/\/+$/, "");

async function request<T = unknown>(url: string, options: RequestInit = {}): Promise<T> {
  const resp = await fetch(`${API_BASE_URL}${url}`, options);
  if (!resp.ok) {
    let msg = `HTTP ${resp.status}`;
    try {
      const err = await resp.json();
      msg = err.detail || JSON.stringify(err);
    } catch {
      msg = await resp.text();
    }
    throw new Error(msg);
  }
  const ct = resp.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    return (await resp.json()) as T;
  }
  return resp as unknown as T;
}

const BACKEND_SORT_KEYS = new Set(["default", "size_asc", "size_desc", "name", "updated"]);

export const api = {
  searchDatasets(params: Partial<DatasetFilters>, signal?: AbortSignal) {
    const qs = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => {
      if (k === "exact") {
        if (v === true) qs.set("exact", "true");
        return;
      }
      if (k === "sort_by") {
        const s = String(v || "default");
        qs.set("sort_by", BACKEND_SORT_KEYS.has(s) ? s : "default");
        return;
      }
      if (Array.isArray(v)) {
        if (v.length) qs.set(k, v.join(","));
      } else if (v) {
        qs.set(k, String(v));
      }
    });
    return request<SearchResponse>(`/api/datasets?${qs.toString()}`, { signal });
  },

  getDataset(id: number, signal?: AbortSignal) {
    return request<DatasetItem>(`/api/datasets/${id}`, { signal });
  },

  createDataset(payload: Record<string, unknown>) {
    return request<DatasetItem>("/api/datasets", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  updateDataset(id: number, payload: Record<string, unknown>) {
    return request<DatasetItem>(`/api/datasets/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  deleteDataset(id: number) {
    return request<{ deleted: boolean; id: number }>(`/api/datasets/${id}`, {
      method: "DELETE",
    });
  },

  compareDatasets(ids: number[]) {
    return request<{ items: DatasetItem[] }>("/api/datasets/compare", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids }),
    });
  },

  async exportDatasets(ids: number[], format: "markdown" | "csv" | "bibtex") {
    const resp = await request<Response>("/api/datasets/export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ids, format }),
    });
    return resp.blob();
  },

  getNotes() {
    return request<{ notes: ImportNote[] }>("/api/notes");
  },

  ingestUrl(payload: {
    url: string;
    domain?: string;
    name?: string;
    custodian?: string;
    use_llm?: boolean;
    save_to_db?: boolean;
  }) {
    return request<{ dataset: DatasetItem; message: string }>("/api/ingest/url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  ingestPdf(formData: FormData) {
    return request<{ dataset: DatasetItem; message: string }>("/api/ingest/pdf", {
      method: "POST",
      body: formData,
    });
  },

  ingestExcel(formData: FormData) {
    return request<{ imported: number; notes_saved: number }>("/api/ingest/excel", {
      method: "POST",
      body: formData,
    });
  },

  analyzeDataset(id: number, mode: "auto" | "rule" | "llm" = "auto") {
    return request<{ dataset: DatasetItem; message: string }>(`/api/datasets/${id}/analyze`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
  },

  profileDataset(id: number, maxSingleFileMb = 300, forceRedownload = false) {
    return request<{ ok: boolean; dataset: DatasetItem; message: string }>(
      `/api/datasets/${id}/profile`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          max_single_file_mb: maxSingleFileMb,
          force_redownload: forceRedownload,
        }),
      }
    );
  },

  uploadDatasetSample(id: number, formData: FormData) {
    return request<{ ok: boolean; dataset: DatasetItem; message: string }>(
      `/api/datasets/${id}/profile/upload`,
      {
        method: "POST",
        body: formData,
      }
    );
  },

  getLlmSettings() {
    return request<LlmSettings>("/api/settings/llm");
  },

  saveLlmSettings(payload: {
    base_url: string;
    model: string;
    api_key?: string | null;
    clear_api_key?: boolean;
  }) {
    return request<LlmSettings>("/api/settings/llm", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  testLlmSettings() {
    return request<{ ok: boolean; message: string }>("/api/settings/llm/test", {
      method: "POST",
    });
  },

  fetchLlmModels(payload: {
    base_url: string;
    api_key?: string | null;
    use_saved_key?: boolean;
  }) {
    return request<LlmModelsResponse>("/api/settings/llm/models", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  },

  getSynonyms() {
    return request<SynonymsResponse>("/api/settings/synonyms");
  },

  saveSynonyms(customGroups: string[][]) {
    return request<SynonymsResponse>("/api/settings/synonyms", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ custom_groups: customGroups }),
    });
  },
};
