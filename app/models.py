"""Pydantic data models for PHM-DataWiki API requests and responses."""

from __future__ import annotations

from typing import Any, Literal
from pydantic import BaseModel, Field


class DatasetLinkItem(BaseModel):
    id: int | None = None
    label: str = ""
    url: str
    is_primary: bool = False
    sort_order: int = 0
    hyperlink_verified: bool = False


class SizePartItem(BaseModel):
    label: str = ""
    raw: str
    bytes: int


class DatasetCreate(BaseModel):
    domain: str
    domain_owner: str = ""
    source_seq: int | None = None
    name: str
    aliases: list[str] = Field(default_factory=list)
    summary: str = ""
    purpose_or_notes: str = ""
    g_semantics: Literal["用途说明", "工况备注"] = "用途说明"
    custodian: str = ""
    source_platform: str = ""
    size_raw: str = ""
    size_bytes_min: int | None = None
    size_bytes_max: int | None = None
    size_parts: list[dict[str, Any]] = Field(default_factory=list)
    size_confidence: Literal["exact", "approx", "unknown"] = "unknown"
    size_tier: Literal["light", "medium", "large", "xlarge", "unknown"] = "unknown"
    sub_object: str = ""
    tasks: list[str] = Field(default_factory=list)
    signals: list[str] = Field(default_factory=list)
    operating_conditions: str = ""
    run_to_failure: Literal["yes", "no", "partial", "unknown"] = "unknown"
    data_format: str = ""
    sample_scale: str = ""
    failure_definition: str = ""
    analysis_highlights: str = ""
    pitfalls: str = ""
    analysis_source: Literal["rule", "llm", "manual"] = "rule"
    bibtex: str = ""
    keywords_zh: list[str] = Field(default_factory=list)
    keywords_en: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)
    links: list[DatasetLinkItem] = Field(default_factory=list)
    created_by: str | None = None


class DatasetUpdate(BaseModel):
    domain: str | None = None
    name: str | None = None
    aliases: list[str] | None = None
    summary: str | None = None
    purpose_or_notes: str | None = None
    g_semantics: Literal["用途说明", "工况备注"] | None = None
    custodian: str | None = None
    size_raw: str | None = None
    sub_object: str | None = None
    tasks: list[str] | None = None
    signals: list[str] | None = None
    operating_conditions: str | None = None
    run_to_failure: Literal["yes", "no", "partial", "unknown"] | None = None
    data_format: str | None = None
    sample_scale: str | None = None
    failure_definition: str | None = None
    analysis_highlights: str | None = None
    pitfalls: str | None = None
    analysis_source: Literal["rule", "llm", "manual"] | None = None
    bibtex: str | None = None
    keywords_zh: list[str] | None = None
    keywords_en: list[str] | None = None
    tags: list[str] | None = None
    links: list[DatasetLinkItem] | None = None
    updated_by: str | None = None


class CompareRequest(BaseModel):
    ids: list[int] = Field(min_length=1, max_length=10)


class ExportRequest(BaseModel):
    ids: list[int] = Field(default_factory=list)
    format: Literal["markdown", "csv", "bibtex"] = "markdown"


class UrlIngestRequest(BaseModel):
    url: str
    domain: str = ""
    name: str = ""
    custodian: str = ""
    use_llm: bool = True
    save_to_db: bool = True


class AnalyzeRequest(BaseModel):
    mode: Literal["auto", "rule", "llm"] = "auto"


class ProfileRequest(BaseModel):
    max_single_file_mb: int = Field(default=300, ge=1, le=2048)
    force_redownload: bool = False


class SynonymsUpdateRequest(BaseModel):
    custom_groups: list[list[str]] = Field(default_factory=list)


class LlmSettingsUpdateRequest(BaseModel):
    base_url: str = ""
    model: str = ""
    api_key: str | None = None
    clear_api_key: bool = False


class LlmModelsFetchRequest(BaseModel):
    base_url: str = ""
    api_key: str | None = None
    use_saved_key: bool = True
