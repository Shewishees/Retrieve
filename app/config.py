"""Application configuration loaded from environment variables / .env."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
ENV_PATH = BASE_DIR / ".env"
load_dotenv(ENV_PATH, override=False)

DATA_DIR = BASE_DIR / "data"
DB_PATH = Path(os.getenv("PHM_DB_PATH", str(DATA_DIR / "phm_wiki.db")))
SAMPLES_DIR = Path(os.getenv("PHM_SAMPLES_DIR", str(DATA_DIR / "samples")))
PREVIEWS_DIR = Path(os.getenv("PHM_PREVIEWS_DIR", str(DATA_DIR / "previews")))
DEFAULT_EXCEL_PATH = BASE_DIR / "性能退化预测数据集.xlsx"

# Download & archive extraction safety limits
MAX_SINGLE_FILE_BYTES = int(os.getenv("MAX_SINGLE_FILE_BYTES", str(300 * 1024 * 1024)))
MAX_TOTAL_DOWNLOAD_BYTES = int(os.getenv("MAX_TOTAL_DOWNLOAD_BYTES", str(1200 * 1024 * 1024)))
MAX_EXTRACT_SINGLE_FILE_BYTES = int(
    os.getenv("MAX_EXTRACT_SINGLE_FILE_BYTES", str(500 * 1024 * 1024))
)
MAX_EXTRACT_TOTAL_BYTES = int(os.getenv("MAX_EXTRACT_TOTAL_BYTES", str(1024 * 1024 * 1024)))
MAX_EXTRACT_FILES = int(os.getenv("MAX_EXTRACT_FILES", "2000"))
MAX_ZIP_NEST_DEPTH = int(os.getenv("MAX_ZIP_NEST_DEPTH", "2"))

# LLM config strictly from env/.env (never stored in SQLite)
def get_llm_env_config() -> dict[str, str | float]:
    """Read LLM configuration strictly from environment variables."""
    load_dotenv(ENV_PATH, override=False)
    return {
        "base_url": os.getenv("LLM_BASE_URL", "").strip(),
        "api_key": os.getenv("LLM_API_KEY", "").strip(),
        "model": os.getenv("LLM_MODEL", "").strip(),
        "timeout": float(os.getenv("LLM_TIMEOUT_SECONDS", "45") or "45"),
    }


def _format_env_line(key: str, value: str) -> str:
    clean = value.replace("\r", "").replace("\n", "").strip()
    if any(ch in clean for ch in (" ", "#", '"', "'", "$")):
        escaped = clean.replace("\\", "\\\\").replace('"', '\\"')
        return f'{key}="{escaped}"'
    return f"{key}={clean}"


def save_llm_env_config(
    base_url: str,
    model: str,
    api_key: str | None = None,
    clear_api_key: bool = False,
) -> dict[str, str | float]:
    """
    Persist LLM configuration strictly into ENV_PATH (.env) and hot-reload os.environ.
    Never writes secrets to SQLite.
    """
    updates: dict[str, str | None] = {
        "LLM_BASE_URL": base_url.strip(),
        "LLM_MODEL": model.strip(),
    }
    if clear_api_key:
        updates["LLM_API_KEY"] = None
    elif api_key is not None and api_key.strip() != "":
        updates["LLM_API_KEY"] = api_key.strip()

    existing_lines: list[str] = []
    if ENV_PATH.exists():
        existing_lines = ENV_PATH.read_text(encoding="utf-8").splitlines()

    handled: set[str] = set()
    new_lines: list[str] = []
    for line in existing_lines:
        stripped = line.strip()
        matched_key = None
        if stripped and not stripped.startswith("#") and "=" in stripped:
            k = stripped.split("=", 1)[0].strip()
            if k in updates:
                matched_key = k
        if matched_key is None:
            new_lines.append(line)
            continue
        handled.add(matched_key)
        val = updates[matched_key]
        if val is not None:
            new_lines.append(_format_env_line(matched_key, val))

    for k, val in updates.items():
        if k not in handled and val is not None:
            new_lines.append(_format_env_line(k, val))

    content = "\n".join(new_lines) + ("\n" if new_lines else "")
    ENV_PATH.write_text(content, encoding="utf-8")

    for k, val in updates.items():
        if val is None:
            os.environ.pop(k, None)
        else:
            os.environ[k] = val

    return get_llm_env_config()


def ensure_runtime_dirs() -> None:
    """Create runtime data directories if absent."""
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    SAMPLES_DIR.mkdir(parents=True, exist_ok=True)
    PREVIEWS_DIR.mkdir(parents=True, exist_ok=True)
