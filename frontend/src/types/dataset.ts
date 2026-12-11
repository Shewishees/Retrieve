export interface DatasetLink {
  id?: number;
  label: string;
  url: string;
  is_primary?: boolean;
  sort_order?: number;
  hyperlink_verified?: boolean;
}

export interface SizePart {
  label: string;
  raw: string;
  bytes: number;
}

export interface NumericColStat {
  column: string;
  mean: number;
  std: number;
  min: number;
  max: number;
}

export interface DatasetProfile {
  total_files?: number;
  extensions?: Record<string, number>;
  downloaded_mb?: number;
  representative_file?: string;
  sample_summary?: {
    selected_channel?: string;
    columns_count?: number;
    sampled_rows?: number;
    numeric_stats?: NumericColStat[];
    [key: string]: unknown;
  };
  [key: string]: unknown;
}

export interface MatchReason {
  field: string;
  term: string;
  via_synonym: boolean;
}

export type RunToFailure = "yes" | "no" | "partial" | "unknown";
export type SizeTier = "light" | "medium" | "large" | "xlarge" | "unknown";
export type VerificationStatus = "metadata_only" | "downloaded" | "profiled" | "failed";
export type AnalysisSource = "rule" | "llm" | "manual";

export interface DatasetItem {
  id: number;
  slug: string;
  domain: string;
  domain_owner: string;
  source_seq: number | null;
  name: string;
  aliases: string[];
  summary: string;
  purpose_or_notes: string;
  g_semantics: "用途说明" | "工况备注" | string;
  custodian: string;
  source_platform: string;
  primary_url: string;
  size_raw: string;
  size_bytes_min: number | null;
  size_bytes_max: number | null;
  size_parts: SizePart[];
  size_confidence: "exact" | "approx" | "unknown" | string;
  size_tier: SizeTier | string;
  sub_object: string;
  tasks: string[];
  signals: string[];
  operating_conditions: string;
  run_to_failure: RunToFailure | string;
  data_format: string;
  sample_scale: string;
  failure_definition: string;
  analysis_highlights: string;
  pitfalls: string;
  analysis_source: AnalysisSource | string;
  bibtex: string;
  keywords_zh: string[];
  keywords_en: string[];
  tags: string[];
  verification_status: VerificationStatus | string;
  verification_error: string;
  local_sample_path: string;
  profile: DatasetProfile;
  preview_image_path: string;
  links: DatasetLink[];
  match_reasons?: MatchReason[];
  created_by?: string | null;
  updated_by?: string | null;
  created_at?: string;
  updated_at?: string;
}

export interface FacetMeta {
  signal_by_domain: Record<string, string[]>;
  task_by_domain: Record<string, string[]>;
  task_allowed_rtf: Record<string, string[]>;
  rtf_labels_by_domain: Record<string, Record<string, string>>;
  custodian_domains: Record<string, string>;
}

export interface FacetsMap {
  domain: Record<string, number>;
  custodian: Record<string, number>;
  task: Record<string, number>;
  signal: Record<string, number>;
  run_to_failure: Record<string, number>;
  size_tier: Record<string, number>;
  verification_status: Record<string, number>;
  [key: string]: Record<string, number>;
}

export interface SearchResponse {
  total: number;
  total_in_db: number;
  items: DatasetItem[];
  facets: FacetsMap;
  facet_meta: FacetMeta;
  synonym_hints: string[];
  expanded_terms: string[];
  size_tier_labels?: Record<string, string>;
  rtf_labels?: Record<string, string>;
}

export type SortOption =
  | "default"
  | "size_asc"
  | "size_desc"
  | "name"
  | "name_desc"
  | "updated"
  | "domain_asc"
  | "domain_desc"
  | "rtf_asc"
  | "rtf_desc"
  | "status_asc"
  | "status_desc";

export interface DatasetFilters {
  q: string;
  exact: boolean;
  domain: string[];
  task: string[];
  signal: string[];
  run_to_failure: string[];
  size_tier: string[];
  verification_status: string[];
  custodian: string[];
  sort_by: SortOption;
}

export interface ImportNote {
  id?: number;
  source_file: string;
  sheet_name?: string;
  row_num: number;
  note_text: string;
}

export interface LlmProviderPreset {
  id: string;
  label: string;
  base_url: string;
  requires_key: boolean;
}

export interface LlmModelOption {
  id: string;
  is_chat: boolean;
  recommended: boolean;
}

export interface LlmModelsResponse {
  ok: boolean;
  resolved_base_url: string;
  corrected: boolean;
  correction_note: string;
  models: LlmModelOption[];
  chat_count: number;
  total_count: number;
  recommended_model: string;
  message: string;
}

export interface LlmSettings {
  configured: boolean;
  source: string;
  base_url: string;
  model: string;
  api_key_masked: string;
  presets?: LlmProviderPreset[];
  correction_note?: string;
}

export interface SynonymsResponse {
  custom_groups: string[][];
}
