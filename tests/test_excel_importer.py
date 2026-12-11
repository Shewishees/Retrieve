"""Regression tests for pure-XML Excel parsing on the real Tencent Office workbook."""

from pathlib import Path

from app.config import DEFAULT_EXCEL_PATH
from app.db import db_session, init_db, list_import_notes, search_datasets
from app.services.excel_importer import (
    import_parsed_to_db,
    parse_csv_table,
    parse_size_field,
    parse_xlsx_xml,
)


def test_real_excel_parses_exact_55_datasets_and_footer_note():
    assert DEFAULT_EXCEL_PATH.exists(), f"Missing {DEFAULT_EXCEL_PATH}"
    parsed = parse_xlsx_xml(DEFAULT_EXCEL_PATH)
    records = parsed["records"]
    notes = parsed["notes"]

    # Exact total = 55 (Battery 16 + Engine 17 + Bearing 22)
    assert len(records) == 55
    by_domain = {}
    for r in records:
        by_domain.setdefault(r["domain"], []).append(r)

    assert len(by_domain["电池"]) == 16
    assert len(by_domain["发动机"]) == 17
    assert len(by_domain["轴承"]) == 22

    # Battery rows 16-17 (outside A2:A15 merge) must inherit domain '电池'
    bat_15 = [r for r in by_domain["电池"] if r["source_seq"] == 15][0]
    bat_16 = [r for r in by_domain["电池"] if r["source_seq"] == 16][0]
    assert bat_15["domain_owner"] == "赵蕾开"
    assert bat_16["custodian"] == "赵蕾开"

    # Bearing rows 49-56 (#15-#22 outside A35:A48 merge) must inherit domain '轴承'
    brg_15 = [r for r in by_domain["轴承"] if r["source_seq"] == 15][0]
    brg_22 = [r for r in by_domain["轴承"] if r["source_seq"] == 22][0]
    assert brg_15["domain"] == "轴承"
    assert brg_22["domain"] == "轴承"
    assert brg_22["g_semantics"] == "工况备注"

    # Row 57 footer note must be captured in notes, NOT as a dataset
    assert len(notes) == 1
    assert "等等领域" in notes[0]["note_text"]
    assert notes[0]["row_num"] == 57

    # All 22 bearing records must have URLs from pure text even without XML hyperlink objects
    for r in by_domain["轴承"]:
        assert len(r["links"]) >= 1
        assert r["primary_url"].startswith("http")

    # PHM 2024 (#4) & PHM 2025 (#5) must each have 3 labeled links (训练/测试/验证)
    phm24 = [r for r in by_domain["发动机"] if r["source_seq"] == 4][0]
    phm25 = [r for r in by_domain["发动机"] if r["source_seq"] == 5][0]
    assert [l["label"] for l in phm24["links"]] == ["训练", "测试", "验证"]
    assert [l["label"] for l in phm25["links"]] == ["训练", "测试", "验证"]


def test_heterogeneous_size_parsing():
    s_multi = parse_size_field("训练：21.5MB\n测试：351KB\n验证：343KB")
    assert s_multi["size_confidence"] == "exact"
    assert len(s_multi["size_parts"]) == 3
    assert s_multi["size_bytes_max"] == 21500000 + 351000 + 343000
    assert s_multi["size_tier"] == "light"

    s_dual = parse_size_field("数据本体镜像约 4.44 GB；整镜像约 9.93 GB")
    assert s_dual["size_confidence"] == "approx"
    assert s_dual["size_bytes_min"] == int(4.44 * 1000**3)
    assert s_dual["size_bytes_max"] == int(9.93 * 1000**3)
    assert s_dual["size_tier"] == "large"

    s_gib = parse_size_field("约 141.57 GiB（页面标 152.0 GB）")
    assert s_gib["size_bytes_max"] >= int(141.57 * 1024**3)
    assert s_gib["size_tier"] == "xlarge"

    s_unk = parse_size_field("公开页未直接给总量")
    assert s_unk["size_bytes_min"] is None
    assert s_unk["size_bytes_max"] is None
    assert s_unk["size_confidence"] == "unknown"
    assert s_unk["size_tier"] == "unknown"


def test_idempotent_reimport_to_sqlite(tmp_path: Path):
    db_file = tmp_path / "test.db"
    init_db(db_file)
    parsed = parse_xlsx_xml(DEFAULT_EXCEL_PATH)

    with db_session(db_file) as conn:
        r1 = import_parsed_to_db(conn, parsed)
        r2 = import_parsed_to_db(conn, parsed)
        assert r1["imported"] == 55
        assert r2["imported"] == 55
        res = search_datasets(conn)
        assert res["total_in_db"] == 55
        notes = list_import_notes(conn)
        assert len(notes) == 1


def test_csv_importer_fallback():
    csv_bytes = (
        "数据集领域,序号,数据集名称,数据集简介,数据集链接,大小,数据集用途,负责人\n"
        "电池（领域负责人：测试员）,1,SampleBat,LFP快充电池老化数据,https://example.com/bat.zip,约12MB,RUL预测,测试员\n"
    ).encode("utf-8")
    parsed = parse_csv_table(csv_bytes)
    assert len(parsed["records"]) == 1
    assert parsed["records"][0]["domain"] == "电池"
    assert parsed["records"][0]["size_tier"] == "light"
