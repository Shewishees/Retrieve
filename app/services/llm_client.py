"""OpenAI-compatible LLM URL normalization, provider presets, and model discovery."""

from __future__ import annotations

import re
from typing import Any
from urllib.parse import urlparse

import httpx

PROVIDER_PRESETS: list[dict[str, Any]] = [
    {
        "id": "deepseek",
        "label": "DeepSeek",
        "base_url": "https://api.deepseek.com/v1",
        "requires_key": True,
    },
    {
        "id": "openai",
        "label": "OpenAI",
        "base_url": "https://api.openai.com/v1",
        "requires_key": True,
    },
    {
        "id": "siliconflow",
        "label": "硅基流动",
        "base_url": "https://api.siliconflow.cn/v1",
        "requires_key": True,
    },
    {
        "id": "dashscope",
        "label": "阿里云百炼",
        "base_url": "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "requires_key": True,
    },
    {
        "id": "openrouter",
        "label": "OpenRouter",
        "base_url": "https://openrouter.ai/api/v1",
        "requires_key": True,
    },
    {
        "id": "ollama",
        "label": "本地 Ollama",
        "base_url": "http://127.0.0.1:11434/v1",
        "requires_key": False,
    },
]

_LOCAL_HOSTS = {"localhost", "127.0.0.1", "0.0.0.0", "::1"}

_CONSOLE_DOMAIN_MAP: dict[str, tuple[str, str]] = {
    "platform.deepseek.com": ("https://api.deepseek.com/v1", "DeepSeek 控制台"),
    "chat.deepseek.com": ("https://api.deepseek.com/v1", "DeepSeek 网页版"),
    "deepseek.com": ("https://api.deepseek.com/v1", "DeepSeek 官网"),
    "www.deepseek.com": ("https://api.deepseek.com/v1", "DeepSeek 官网"),
    "platform.openai.com": ("https://api.openai.com/v1", "OpenAI 控制台"),
    "chatgpt.com": ("https://api.openai.com/v1", "ChatGPT 网页版"),
    "openai.com": ("https://api.openai.com/v1", "OpenAI 官网"),
    "www.openai.com": ("https://api.openai.com/v1", "OpenAI 官网"),
    "cloud.siliconflow.cn": ("https://api.siliconflow.cn/v1", "硅基流动控制台"),
    "siliconflow.cn": ("https://api.siliconflow.cn/v1", "硅基流动官网"),
    "www.siliconflow.cn": ("https://api.siliconflow.cn/v1", "硅基流动官网"),
    "bailian.console.aliyun.com": (
        "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "阿里云百炼控制台",
    ),
    "dashscope.console.aliyun.com": (
        "https://dashscope.aliyuncs.com/compatible-mode/v1",
        "阿里云灵积控制台",
    ),
    "console.groq.com": ("https://api.groq.com/openai/v1", "Groq 控制台"),
    "aistudio.google.com": (
        "https://generativelanguage.googleapis.com/v1beta/openai",
        "Google AI Studio",
    ),
    "platform.moonshot.cn": ("https://api.moonshot.cn/v1", "Moonshot 控制台"),
    "kimi.moonshot.cn": ("https://api.moonshot.cn/v1", "Kimi 网页版"),
}

_NON_CHAT_PATTERNS = (
    "embedding",
    "embed",
    "whisper",
    "tts",
    "dall-e",
    "moderation",
    "rerank",
    "bge-",
    "jina-embeddings",
    "text-similarity",
    "text-search",
    "code-search",
    "transcribe",
    "speech",
    "realtime",
    "audio-preview",
    "flux",
    "stable-diffusion",
    "sdxl",
    "kolors",
    "cogview",
    "sora",
    "imagen",
    "veo",
    "davinci-002",
    "babbage-002",
    "omni-moderation",
)

_CHAT_PRIORITY = (
    "deepseek-chat",
    "gpt-4o-mini",
    "gpt-4.1-mini",
    "gpt-4o",
    "qwen-plus",
    "qwen-turbo",
    "qwen-max",
    "claude-3-7-sonnet",
    "claude-3-5-sonnet",
    "gemini-2.5-flash",
    "gemini-2.0-flash",
    "deepseek-ai/DeepSeek-V3",
    "deepseek-reasoner",
    "moonshot-v1",
    "glm-4",
)


def is_local_llm_url(url: str) -> bool:
    """Return True if URL targets a local loopback host (e.g. Ollama / vLLM / LM Studio)."""
    raw = (url or "").strip()
    if not raw:
        return False
    probe = raw if re.match(r"^https?://", raw, re.IGNORECASE) else f"http://{raw}"
    host = (urlparse(probe).hostname or "").lower()
    return host in _LOCAL_HOSTS


def normalize_llm_base_url(raw_url: str) -> tuple[str, str | None]:
    """
    Clean an LLM API Base URL, strip accidental endpoint suffixes, and auto-correct
    common web console / homepage domains to their OpenAI-compatible API endpoint.
    """
    cleaned = (raw_url or "").strip().rstrip("/")
    if not cleaned:
        return "", None

    if not re.match(r"^https?://", cleaned, re.IGNORECASE):
        scheme = "http://" if is_local_llm_url(cleaned) else "https://"
        cleaned = f"{scheme}{cleaned}"

    stripped_suffix = False
    for suffix in ("/chat/completions", "/completions", "/models"):
        if cleaned.lower().endswith(suffix):
            cleaned = cleaned[: -len(suffix)].rstrip("/")
            stripped_suffix = True
            break

    parsed = urlparse(cleaned)
    host = (parsed.hostname or "").lower()
    path = (parsed.path or "").strip("/")

    if host in _CONSOLE_DOMAIN_MAP:
        target, source_label = _CONSOLE_DOMAIN_MAP[host]
        return target, f"检测到 {source_label} 网址，已自动修正为 API 端点 {target}"

    if host == "openrouter.ai" and path in ("", "keys", "models"):
        target = "https://openrouter.ai/api/v1"
        return target, f"检测到 OpenRouter 网页地址，已自动修正为 API 端点 {target}"

    if host == "open.bigmodel.cn" and "/api/paas" not in f"/{path}":
        target = "https://open.bigmodel.cn/api/paas/v4"
        return target, f"检测到智谱开放平台网址，已自动修正为 API 端点 {target}"

    if stripped_suffix:
        return cleaned, f"已自动移除多余接口后缀，保留 Base URL：{cleaned}"

    return cleaned, None


def build_candidate_base_urls(normalized_url: str) -> list[str]:
    """Build ordered candidate base URLs (e.g. probing /v1 on bare domains)."""
    u = (normalized_url or "").strip().rstrip("/")
    if not u:
        return []
    path = urlparse(u).path.strip("/")
    if path == "":
        return [f"{u}/v1", u]
    if not re.search(r"/v\d+(?:beta)?(?:/openai)?$", u, re.IGNORECASE) and not u.endswith(
        "/compatible-mode/v1"
    ):
        return [u, f"{u}/v1"]
    return [u]


def classify_and_sort_models(raw_ids: list[str]) -> tuple[list[dict[str, Any]], str]:
    """Classify models into chat vs non-chat, sort with recommended chat models first."""
    seen: set[str] = set()
    unique_ids: list[str] = []
    for mid in raw_ids:
        val = str(mid or "").strip()
        if val and val not in seen:
            seen.add(val)
            unique_ids.append(val)

    def _priority_rank(mid: str) -> int:
        low = mid.lower()
        for idx, pat in enumerate(_CHAT_PRIORITY):
            p_low = pat.lower()
            if low == p_low or low.startswith(f"{p_low}-") or low.startswith(f"{p_low}:"):
                return idx
        return len(_CHAT_PRIORITY)

    items: list[dict[str, Any]] = []
    for mid in unique_ids:
        low = mid.lower()
        is_chat = not any(pat in low for pat in _NON_CHAT_PATTERNS)
        items.append({"id": mid, "is_chat": is_chat, "recommended": False})

    items.sort(
        key=lambda m: (
            0 if m["is_chat"] else 1,
            _priority_rank(m["id"]) if m["is_chat"] else len(_CHAT_PRIORITY),
            m["id"].lower(),
        )
    )

    recommended = ""
    if items:
        items[0]["recommended"] = True
        recommended = items[0]["id"]
    return items, recommended


def _extract_model_ids(payload: Any) -> list[str]:
    ids: list[str] = []
    if isinstance(payload, dict):
        data = payload.get("data")
        if isinstance(data, list):
            for entry in data:
                if isinstance(entry, dict) and entry.get("id"):
                    ids.append(str(entry["id"]))
                elif isinstance(entry, str):
                    ids.append(entry)
        if not ids and isinstance(payload.get("models"), list):
            for entry in payload["models"]:
                if isinstance(entry, dict):
                    val = entry.get("id") or entry.get("name") or entry.get("model")
                    if val:
                        ids.append(str(val))
                elif isinstance(entry, str):
                    ids.append(entry)
    elif isinstance(payload, list):
        for entry in payload:
            if isinstance(entry, dict) and (entry.get("id") or entry.get("name")):
                ids.append(str(entry.get("id") or entry.get("name")))
            elif isinstance(entry, str):
                ids.append(entry)
    return ids


def fetch_available_models(
    raw_base_url: str,
    api_key: str,
    timeout: float = 12.0,
) -> dict[str, Any]:
    """
    Query GET {base_url}/models using an in-memory API key (never persisted or logged).
    Auto-corrects console URLs and probes /v1 when missing.
    """
    norm_url, correction_note = normalize_llm_base_url(raw_base_url)
    if not norm_url:
        return {
            "ok": False,
            "resolved_base_url": "",
            "corrected": False,
            "correction_note": "",
            "models": [],
            "chat_count": 0,
            "total_count": 0,
            "recommended_model": "",
            "message": "请先填写 API Base URL。",
        }

    key = (api_key or "").strip()
    local = is_local_llm_url(norm_url)
    if not key and not local:
        return {
            "ok": False,
            "resolved_base_url": norm_url,
            "corrected": bool(correction_note),
            "correction_note": correction_note or "",
            "models": [],
            "chat_count": 0,
            "total_count": 0,
            "recommended_model": "",
            "message": "请先填写 API Key（本地 Ollama 除外）。",
        }

    headers: dict[str, str] = {"Accept": "application/json"}
    if key:
        headers["Authorization"] = f"Bearer {key}"

    candidates = build_candidate_base_urls(norm_url)
    last_error = ""
    raw_trimmed = (raw_base_url or "").strip().rstrip("/")

    try:
        with httpx.Client(timeout=timeout, follow_redirects=True) as client:
            for cand in candidates:
                models_url = f"{cand}/models"
                try:
                    resp = client.get(models_url, headers=headers)
                except Exception as exc:
                    last_error = f"连接 {models_url} 失败 ({type(exc).__name__})"
                    continue

                if resp.status_code in (401, 403):
                    return {
                        "ok": False,
                        "resolved_base_url": norm_url,
                        "corrected": bool(correction_note),
                        "correction_note": correction_note or "",
                        "models": [],
                        "chat_count": 0,
                        "total_count": 0,
                        "recommended_model": "",
                        "message": f"API Key 无效或无权限（HTTP {resp.status_code}），请检查密钥是否正确。",
                    }

                if resp.status_code == 200:
                    try:
                        payload = resp.json()
                    except Exception:
                        last_error = f"接口 {models_url} 返回了非 JSON 内容，可能不是 OpenAI 兼容端点。"
                        continue
                    raw_ids = _extract_model_ids(payload)
                    if raw_ids:
                        models_list, recommended = classify_and_sort_models(raw_ids)
                        chat_count = sum(1 for m in models_list if m["is_chat"])
                        note = correction_note or (f"已自动补全端点为 {cand}" if cand != norm_url else "")
                        return {
                            "ok": True,
                            "resolved_base_url": cand,
                            "corrected": bool(correction_note or cand != raw_trimmed),
                            "correction_note": note,
                            "models": models_list,
                            "chat_count": chat_count,
                            "total_count": len(models_list),
                            "recommended_model": recommended,
                            "message": f"已获取 {len(models_list)} 个可用模型（对话模型 {chat_count} 个）。",
                        }
                    last_error = f"接口 {models_url} 返回的模型列表为空。"
                    continue

                last_error = f"接口 {models_url} 返回 HTTP {resp.status_code}"

            # Fallback for bare local Ollama /api/tags
            if local:
                parsed = urlparse(norm_url)
                tags_url = f"{parsed.scheme}://{parsed.netloc}/api/tags"
                try:
                    r_tags = client.get(tags_url, headers=headers)
                    if r_tags.status_code == 200:
                        raw_ids = _extract_model_ids(r_tags.json())
                        if raw_ids:
                            models_list, recommended = classify_and_sort_models(raw_ids)
                            chat_count = sum(1 for m in models_list if m["is_chat"])
                            v1_url = f"{parsed.scheme}://{parsed.netloc}/v1"
                            return {
                                "ok": True,
                                "resolved_base_url": v1_url,
                                "corrected": v1_url != raw_trimmed,
                                "correction_note": f"已从本地 Ollama 发现模型，OpenAI 兼容端点：{v1_url}",
                                "models": models_list,
                                "chat_count": chat_count,
                                "total_count": len(models_list),
                                "recommended_model": recommended,
                                "message": f"已获取 {len(models_list)} 个本地 Ollama 模型。",
                            }
                except Exception:
                    pass
    except Exception as exc:
        last_error = f"拉取模型列表失败 ({type(exc).__name__})"

    msg = (
        f"{last_error}。该接口可能不支持 /models 自动枚举，您仍可手动输入 Model 名称。"
        if last_error
        else "未获取到可用模型列表，您仍可手动输入 Model 名称。"
    )
    return {
        "ok": False,
        "resolved_base_url": norm_url,
        "corrected": bool(correction_note),
        "correction_note": correction_note or "",
        "models": [],
        "chat_count": 0,
        "total_count": 0,
        "recommended_model": "",
        "message": msg,
    }
