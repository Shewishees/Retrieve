"""FastAPI integration tests for Phase 1 CRUD, search, compare, and exports."""

from fastapi.testclient import TestClient

import app.config as cfg
import app.db as db_mod
from app.config import DEFAULT_EXCEL_PATH
from app.db import db_session, init_db
from app.main import create_app
from app.services.excel_importer import import_parsed_to_db, parse_xlsx_xml


def _make_client(tmp_path, monkeypatch) -> TestClient:
    db_file = tmp_path / "api_test.db"
    monkeypatch.setattr(cfg, "DB_PATH", db_file)
    monkeypatch.setattr(db_mod, "DB_PATH", db_file)
    init_db(db_file)
    with db_session(db_file) as conn:
        import_parsed_to_db(conn, parse_xlsx_xml(DEFAULT_EXCEL_PATH))
    application = create_app()
    return TestClient(application)


def test_api_search_crud_compare_export(tmp_path, monkeypatch):
    client = _make_client(tmp_path, monkeypatch)

    # Home HTML & health
    assert client.get("/").status_code == 200
    assert client.get("/api/health").json()["status"] == "ok"

    # Search all 55
    resp = client.get("/api/datasets")
    assert resp.status_code == 200
    data = resp.json()
    assert data["total"] == 55
    assert data["facets"]["domain"]["电池"] == 16
    assert data["facets"]["domain"]["发动机"] == 17
    assert data["facets"]["domain"]["轴承"] == 22

    # Filtering by domain=发动机 keeps only matching custodian (刘泽翰) and exposes facet_meta
    resp_eng = client.get("/api/datasets", params={"domain": "发动机"})
    assert resp_eng.status_code == 200
    eng_body = resp_eng.json()
    cust_facets = eng_body["facets"]["custodian"]
    assert cust_facets == {"刘泽翰": 17}
    assert "电池" in eng_body["facet_meta"]["signal_by_domain"]
    assert "SOC估计" in eng_body["facet_meta"]["task_by_domain"]["电池"]
    assert eng_body["facet_meta"]["task_allowed_rtf"]["RUL预测"] == ["yes", "partial"]
    rtf_labels_by_dom = eng_body["facet_meta"]["rtf_labels_by_domain"]
    assert set(rtf_labels_by_dom["电池"].keys()) == {"yes", "no"}
    assert "partial" not in rtf_labels_by_dom["电池"]
    assert set(rtf_labels_by_dom["发动机"].keys()) == {"yes", "partial", "no"}
    assert set(rtf_labels_by_dom["轴承"].keys()) == {"yes", "partial", "no"}

    # Multi-select OR filtering within the same facet group
    resp_multi = client.get("/api/datasets", params={"domain": "电池,轴承"})
    assert resp_multi.status_code == 200
    assert resp_multi.json()["total"] == 38

    # Search synonym
    resp_syn = client.get("/api/datasets", params={"q": "承轴"})
    assert resp_syn.status_code == 200
    assert resp_syn.json()["total"] >= 22

    # Notes endpoint
    notes_resp = client.get("/api/notes")
    assert len(notes_resp.json()["notes"]) == 1

    # Create manual dataset
    create_resp = client.post(
        "/api/datasets",
        json={
            "domain": "齿轮箱",
            "name": "PHM 2009 Gearbox Challenge",
            "summary": "工业齿轮箱多工况振动与转速故障诊断数据，包含直齿和斜齿。",
            "purpose_or_notes": "齿轮故障诊断与异常检测",
            "size_raw": "约 120MB",
            "links": [{"label": "主页", "url": "https://phmsociety.org/2009", "is_primary": True}],
        },
    )
    assert create_resp.status_code == 200
    created = create_resp.json()
    new_id = created["id"]
    assert "故障诊断" in created["tasks"]

    # Patch keywords
    patch_resp = client.patch(
        f"/api/datasets/{new_id}",
        json={"keywords_zh": ["齿轮箱", "斜齿故障"], "analysis_source": "manual"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["keywords_zh"] == ["齿轮箱", "斜齿故障"]

    # Compare first 3 datasets
    ids = [x["id"] for x in data["items"][:3]]
    cmp_resp = client.post("/api/datasets/compare", json={"ids": ids})
    assert cmp_resp.status_code == 200
    assert len(cmp_resp.json()["items"]) == 3

    # Exports
    md_resp = client.post("/api/datasets/export", json={"ids": ids, "format": "markdown"})
    assert md_resp.status_code == 200
    assert "横向对比矩阵" in md_resp.text

    csv_resp = client.post("/api/datasets/export", json={"ids": ids, "format": "csv"})
    assert csv_resp.status_code == 200
    assert "数据集名称" in csv_resp.content.decode("utf-8-sig")

    bib_resp = client.post("/api/datasets/export", json={"ids": ids, "format": "bibtex"})
    assert bib_resp.status_code == 200
    assert "@misc{" in bib_resp.text

    # Delete custom dataset
    del_resp = client.delete(f"/api/datasets/{new_id}")
    assert del_resp.status_code == 200
    assert client.get(f"/api/datasets/{new_id}").status_code == 404
