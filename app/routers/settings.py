"""Settings routes: read-only masked LLM env status + connectivity check + custom synonyms."""

from __future__ import annotations

import httpx
from fastapi import APIRouter

from app.config import get_llm_env_config, save_llm_env_config
from app.db import db_session, get_custom_synonym_groups, set_setting
from app.models import LlmModelsFetchRequest, LlmSettingsUpdateRequest, SynonymsUpdateRequest
from app.services.llm_client import (
    PROVIDER_PRESETS,
    build_candidate_base_urls,
    fetch_available_models,
    is_local_llm_url,
    normalize_llm_base_url,
)

router = APIRouter(prefix="/api/settings", tags=["settings"])


def _mask_secret(secret: str) -> str:
    if not secret:
        return ""
    if len(secret) <= 8:
        return "***"
    return f"{secret[:3]}***{secret[-4:]}"


def _is_llm_configured(base_url: str, model: str, api_key: str) -> bool:
    return bool(base_url and model and (api_key or is_local_llm_url(base_url)))


@router.get("/llm")
def api_get_llm_settings():
    cfg = get_llm_env_config()
    base_url = str(cfg["base_url"])
    api_key = str(cfg["api_key"])
    model = str(cfg["model"])
    return {
        "configured": _is_llm_configured(base_url, model, api_key),
        "source": "env",
        "base_url": base_url,
        "model": model,
        "api_key_masked": _mask_secret(api_key),
        "presets": PROVIDER_PRESETS,
    }


@router.put("/llm")
def api_update_llm_settings(body: LlmSettingsUpdateRequest):
    norm_url, correction_note = normalize_llm_base_url(body.base_url)
    cfg = save_llm_env_config(
        base_url=norm_url,
        model=body.model,
        api_key=body.api_key,
        clear_api_key=body.clear_api_key,
    )
    base_url = str(cfg["base_url"])
    api_key = str(cfg["api_key"])
    model = str(cfg["model"])
    return {
        "configured": _is_llm_configured(base_url, model, api_key),
        "source": "env",
        "base_url": base_url,
        "model": model,
        "api_key_masked": _mask_secret(api_key),
        "presets": PROVIDER_PRESETS,
        "correction_note": correction_note or "",
    }


@router.post("/llm/models")
def api_fetch_llm_models(body: LlmModelsFetchRequest):
    """Proxy model discovery using an in-memory key or saved .env key without persisting secrets."""
    effective_key = (body.api_key or "").strip()
    if not effective_key and body.use_saved_key:
        effective_key = str(get_llm_env_config()["api_key"])
    return fetch_available_models(body.base_url, effective_key)


@router.post("/llm/test")
def api_test_llm_connection():
    cfg = get_llm_env_config()
    raw_base_url = str(cfg["base_url"]).rstrip("/")
    api_key = str(cfg["api_key"])
    model = str(cfg["model"])
    norm_url, _ = normalize_llm_base_url(raw_base_url)
    if not _is_llm_configured(norm_url, model, api_key):
        return {
            "ok": False,
            "message": "未检测到完整的环境变量配置（需在 .env 设置 LLM_BASE_URL、LLM_API_KEY、LLM_MODEL）。",
        }

    headers: dict[str, str] = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    candidates = build_candidate_base_urls(norm_url)
    last_exc: Exception | None = None
    last_status: int | None = None
    try:
        with httpx.Client(timeout=15.0, follow_redirects=True) as client:
            for idx, cand in enumerate(candidates):
                endpoint = f"{cand}/chat/completions"
                resp = client.post(
                    endpoint,
                    headers=headers,
                    json={
                        "model": model,
                        "max_tokens": 16,
                        "messages": [{"role": "user", "content": "Reply with OK"}],
                    },
                )
                if resp.status_code < 400:
                    return {"ok": True, "message": f"连通成功！模型 {model} 响应正常。"}
                last_status = resp.status_code
                if resp.status_code in (401, 403):
                    return {
                        "ok": False,
                        "message": f"连通失败（HTTP {resp.status_code}）：API Key 无效或无权限。",
                    }
                if resp.status_code in (404, 405) and idx + 1 < len(candidates):
                    continue
                if resp.status_code in (400, 404):
                    return {
                        "ok": False,
                        "message": f"连通失败（HTTP {resp.status_code}）：模型名称「{model}」或接口端点无效，建议点击「获取模型」刷新可用模型列表后重试。",
                    }
                resp.raise_for_status()
    except Exception as exc:
        last_exc = exc

    if last_status is not None:
        return {"ok": False, "message": f"连通失败：HTTP {last_status}"}
    return {"ok": False, "message": f"连通失败: {type(last_exc).__name__}: {last_exc}"}


@router.get("/synonyms")
def api_get_synonyms():
    with db_session() as conn:
        groups = get_custom_synonym_groups(conn)
    return {"custom_groups": groups}


@router.put("/synonyms")
def api_update_synonyms(body: SynonymsUpdateRequest):
    cleaned = []
    for grp in body.custom_groups:
        items = [x.strip() for x in grp if x.strip()]
        if len(items) >= 2:
            cleaned.append(items)
    with db_session() as conn:
        set_setting(conn, "custom_synonyms", cleaned)
    return {"custom_groups": cleaned}
