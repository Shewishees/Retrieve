"""Phase 3 tests: URL/PDF/Excel ingestion, env-only LLM security, and LLM fallback."""

import io
import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import app.config as cfg
import app.db as db_mod
from app.config import DEFAULT_EXCEL_PATH
from app.db import db_session, init_db, set_setting
from app.main import create_app


def _make_client(tmp_path: Path, monkeypatch) -> tuple[TestClient, Path]:
    db_file = tmp_path / "phase3_test.db"
    monkeypatch.setattr(cfg, "DB_PATH", db_file)
    monkeypatch.setattr(db_mod, "DB_PATH", db_file)
    init_db(db_file)
    return TestClient(create_app()), db_file


def test_secret_api_key_never_stored_in_sqlite(tmp_path: Path, monkeypatch):
    client, db_file = _make_client(tmp_path, monkeypatch)
    secret_val = "sk-super-secret-test-key-987654"
    monkeypatch.setenv("LLM_BASE_URL", "https://api.example.com/v1")
    monkeypatch.setenv("LLM_API_KEY", secret_val)
    monkeypatch.setenv("LLM_MODEL", "deepseek-chat")

    # 1) Attempting to store any key/token in app_settings must fail
    with db_session(db_file) as conn:
        with pytest.raises(ValueError):
            set_setting(conn, "llm_api_key", secret_val)

    # 2) Settings endpoint returns masked key only
    resp = client.get("/api/settings/llm")
    assert resp.status_code == 200
    body = resp.json()
    assert body["configured"] is True
    assert body["source"] == "env"
    assert secret_val not in str(body)
    assert body["api_key_masked"] == "sk-***7654"

    # 3) Raw SQLite file bytes must NOT contain secret_val
    raw_db = db_file.read_bytes()
    assert secret_val.encode("utf-8") not in raw_db


def test_put_llm_settings_updates_env_not_sqlite(tmp_path: Path, monkeypatch):
    env_file = tmp_path / ".env"
    monkeypatch.setattr(cfg, "ENV_PATH", env_file)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("LLM_MODEL", raising=False)

    client, db_file = _make_client(tmp_path, monkeypatch)
    secret_key = "sk-inapp-hotreload-secret-4321"

    put_resp = client.put(
        "/api/settings/llm",
        json={
            "base_url": "https://api.deepseek.com/v1",
            "model": "deepseek-chat",
            "api_key": secret_key,
        },
    )
    assert put_resp.status_code == 200
    body = put_resp.json()
    assert body["configured"] is True
    assert body["base_url"] == "https://api.deepseek.com/v1"
    assert body["model"] == "deepseek-chat"
    assert body["api_key_masked"] == "sk-***4321"
    assert secret_key not in str(body)

    # Persisted to .env and never to SQLite
    env_text = env_file.read_text(encoding="utf-8")
    assert "LLM_BASE_URL=https://api.deepseek.com/v1" in env_text
    assert f"LLM_API_KEY={secret_key}" in env_text
    assert secret_key.encode("utf-8") not in db_file.read_bytes()

    # Subsequent GET reflects hot-reloaded configuration
    get_resp = client.get("/api/settings/llm")
    assert get_resp.status_code == 200
    assert get_resp.json()["configured"] is True
    assert get_resp.json()["api_key_masked"] == "sk-***4321"


def test_url_ingest_and_llm_mock_and_fallback(tmp_path: Path, monkeypatch):
    client, _ = _make_client(tmp_path, monkeypatch)

    # Mock fetch_url_metadata so test is deterministic and offline
    monkeypatch.setattr(
        "app.routers.ingest.fetch_url_metadata",
        lambda url: {
            "title": "Mocked Zenodo Bearing Dataset",
            "summary": "滚动轴承加速退化 run-to-failure 振动实验数据，包含25.6kHz采样。",
            "extra_text": "Bearing vibration run-to-failure dataset with temperature.",
            "size_raw": "120 MB",
            "domain_guess": "轴承",
            "platform": "Zenodo",
        },
    )

    # Case A: No LLM configured -> clean fallback to rules
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_MODEL", raising=False)

    r1 = client.post(
        "/api/ingest/url",
        json={"url": "https://zenodo.org/records/123456", "use_llm": True, "save_to_db": True},
    )
    assert r1.status_code == 200
    d1 = r1.json()["dataset"]
    assert d1["domain"] == "轴承"
    assert d1["analysis_source"] == "rule"
    assert d1["run_to_failure"] == "yes"

    # Case B: Mocked LLM response -> analysis_source == "llm"
    monkeypatch.setenv("LLM_BASE_URL", "https://api.example.com/v1")
    monkeypatch.setenv("LLM_API_KEY", "sk-mock-123456789")
    monkeypatch.setenv("LLM_MODEL", "mock-model")

    class FakeHttpResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "choices": [
                    {
                        "message": {
                            "content": '{"sub_object":"滚动球轴承","tasks":["RUL预测","故障诊断"],"signals":["振动加速度","温度"],"operating_conditions":"2000rpm 恒载","run_to_failure":"yes","data_format":".csv","sample_scale":"10只轴承","failure_definition":"20g振动阈值","analysis_highlights":"适合轴承早期RUL研究","pitfalls":"按轴承编号切分避免泄漏","aliases":["MockBearing"],"keywords_zh":["滚动轴承","全寿命退化","振动信号"],"keywords_en":["bearing","RUL","run-to-failure"]}'
                        }
                    }
                ]
            }

    class FakeHttpClient:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, *args, **kwargs):
            return FakeHttpResp()

    monkeypatch.setattr("app.services.analyzer.httpx.Client", FakeHttpClient)

    r2 = client.post(f"/api/datasets/{d1['id']}/analyze", json={"mode": "llm"})
    assert r2.status_code == 200
    d2 = r2.json()["dataset"]
    assert d2["analysis_source"] == "llm"
    assert d2["sub_object"] == "滚动球轴承"
    assert "MockBearing" in d2["aliases"]


def test_pdf_markdown_and_excel_upload_endpoints(tmp_path: Path, monkeypatch):
    client, _ = _make_client(tmp_path, monkeypatch)

    # Markdown document upload via /api/ingest/pdf
    md_bytes = "# LFP Fast-Charging Battery Study\n120 LFP 18650 cells cycled under fast charging for RUL prediction.".encode("utf-8")
    r_md = client.post(
        "/api/ingest/pdf",
        files={"file": ("readme.md", io.BytesIO(md_bytes), "text/markdown")},
        data={"domain": "电池", "use_llm": "false"},
    )
    assert r_md.status_code == 200
    assert r_md.json()["dataset"]["domain"] == "电池"

    # Excel batch upload via /api/ingest/excel using the real Tencent Office workbook
    r_xl = client.post(
        "/api/ingest/excel",
        files={
            "file": (
                "性能退化预测数据集.xlsx",
                io.BytesIO(DEFAULT_EXCEL_PATH.read_bytes()),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert r_xl.status_code == 200
    assert r_xl.json()["imported"] == 55
    assert r_xl.json()["notes_saved"] == 1


def test_local_sample_upload_profile_endpoint(tmp_path: Path, monkeypatch):
    monkeypatch.setattr(cfg, "SAMPLES_DIR", tmp_path / "samples")
    monkeypatch.setattr(cfg, "PREVIEWS_DIR", tmp_path / "previews")
    monkeypatch.setattr("app.routers.ingest.SAMPLES_DIR", tmp_path / "samples")
    monkeypatch.setattr("app.routers.ingest.PREVIEWS_DIR", tmp_path / "previews")

    client, _ = _make_client(tmp_path, monkeypatch)
    created = client.post(
        "/api/datasets",
        json={"domain": "电池", "name": "Local Sample Test Battery", "summary": "Test"},
    ).json()
    did = created["id"]

    csv_payload = "cycle,capacity\n" + "\n".join(f"{i},{2.0 - 0.01*i}" for i in range(1, 35))
    r_up = client.post(
        f"/api/datasets/{did}/profile/upload",
        files={"file": ("cell_data.csv", io.BytesIO(csv_payload.encode("utf-8")), "text/csv")},
    )
    assert r_up.status_code == 200
    body = r_up.json()
    assert body["ok"] is True
    assert body["dataset"]["verification_status"] == "profiled"
    assert (tmp_path / "previews" / f"{created['slug']}.png").exists()


def test_normalize_llm_base_url():
    from app.services.llm_client import normalize_llm_base_url

    u1, note1 = normalize_llm_base_url("https://platform.deepseek.com/")
    assert u1 == "https://api.deepseek.com/v1"
    assert note1 is not None and "DeepSeek" in note1

    u2, note2 = normalize_llm_base_url("https://api.deepseek.com/v1/chat/completions")
    assert u2 == "https://api.deepseek.com/v1"
    assert note2 is not None

    u3, note3 = normalize_llm_base_url("https://platform.openai.com/")
    assert u3 == "https://api.openai.com/v1"
    assert note3 is not None

    u4, note4 = normalize_llm_base_url("localhost:11434")
    assert u4 == "http://localhost:11434"
    assert note4 is None


def test_fetch_llm_models_proxy_security_sorting_and_errors(tmp_path: Path, monkeypatch):
    env_file = tmp_path / ".env"
    monkeypatch.setattr(cfg, "ENV_PATH", env_file)
    monkeypatch.delenv("LLM_BASE_URL", raising=False)
    monkeypatch.delenv("LLM_API_KEY", raising=False)
    monkeypatch.delenv("LLM_MODEL", raising=False)

    client, db_file = _make_client(tmp_path, monkeypatch)
    seen_calls: list[tuple[str, str | None]] = []

    class FakeModelsResp:
        def __init__(self, status_code: int, payload=None):
            self.status_code = status_code
            self._payload = payload

        def json(self):
            return self._payload

    class FakeModelsClient:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url, headers=None):
            auth = (headers or {}).get("Authorization")
            seen_calls.append((url, auth))
            if auth == "Bearer sk-bad-401":
                return FakeModelsResp(401, {"error": "invalid"})
            if "notfound.example.com" in url:
                return FakeModelsResp(404, {})
            return FakeModelsResp(
                200,
                {
                    "data": [
                        {"id": "text-embedding-3-small"},
                        {"id": "whisper-1"},
                        {"id": "deepseek-reasoner"},
                        {"id": "deepseek-chat"},
                    ]
                },
            )

    monkeypatch.setattr("app.services.llm_client.httpx.Client", FakeModelsClient)

    # 1) Unsaved temporary key is used in-memory and NEVER persisted to .env or SQLite
    temp_key = "sk-temp-unsaved-9999"
    r1 = client.post(
        "/api/settings/llm/models",
        json={
            "base_url": "https://platform.deepseek.com/",
            "api_key": temp_key,
            "use_saved_key": True,
        },
    )
    assert r1.status_code == 200
    b1 = r1.json()
    assert b1["ok"] is True
    assert b1["resolved_base_url"] == "https://api.deepseek.com/v1"
    assert b1["corrected"] is True
    assert b1["recommended_model"] == "deepseek-chat"
    assert b1["chat_count"] == 2
    assert b1["total_count"] == 4
    # Chat models sorted ahead of embedding/whisper
    ids1 = [m["id"] for m in b1["models"]]
    assert ids1[:2] == ["deepseek-chat", "deepseek-reasoner"]
    assert b1["models"][2]["is_chat"] is False
    assert seen_calls[-1] == ("https://api.deepseek.com/v1/models", f"Bearer {temp_key}")
    assert not env_file.exists()
    assert temp_key.encode("utf-8") not in db_file.read_bytes()

    # 2) Saved .env key is reused when api_key is omitted
    saved_key = "sk-saved-env-key-1122"
    env_file.write_text(
        f"LLM_BASE_URL=https://api.deepseek.com/v1\nLLM_API_KEY={saved_key}\nLLM_MODEL=deepseek-chat\n",
        encoding="utf-8",
    )
    monkeypatch.setenv("LLM_BASE_URL", "https://api.deepseek.com/v1")
    monkeypatch.setenv("LLM_API_KEY", saved_key)
    monkeypatch.setenv("LLM_MODEL", "deepseek-chat")
    r2 = client.post(
        "/api/settings/llm/models",
        json={"base_url": "https://api.deepseek.com/v1", "api_key": None, "use_saved_key": True},
    )
    assert r2.status_code == 200
    assert r2.json()["ok"] is True
    assert seen_calls[-1] == ("https://api.deepseek.com/v1/models", f"Bearer {saved_key}")

    # 3) Local Ollama URL works with empty key
    r3 = client.post(
        "/api/settings/llm/models",
        json={"base_url": "http://127.0.0.1:11434/v1", "api_key": "", "use_saved_key": False},
    )
    assert r3.status_code == 200
    assert r3.json()["ok"] is True
    assert seen_calls[-1] == ("http://127.0.0.1:11434/v1/models", None)

    # 4) HTTP 401 and HTTP 404 return clear Chinese error messages
    r401 = client.post(
        "/api/settings/llm/models",
        json={"base_url": "https://api.deepseek.com/v1", "api_key": "sk-bad-401", "use_saved_key": False},
    )
    assert r401.status_code == 200
    assert r401.json()["ok"] is False
    assert "密钥" in r401.json()["message"] or "401" in r401.json()["message"]

    r404 = client.post(
        "/api/settings/llm/models",
        json={"base_url": "https://notfound.example.com/v1", "api_key": "sk-ok", "use_saved_key": False},
    )
    assert r404.status_code == 200
    assert r404.json()["ok"] is False
    assert "404" in r404.json()["message"]
