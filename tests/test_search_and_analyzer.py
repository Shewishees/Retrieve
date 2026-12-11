"""Tests for PHM rule analyzer, CJK 2-gram FTS5 search, and synonym expansion."""

from pathlib import Path

from app.config import DEFAULT_EXCEL_PATH
from app.db import db_session, init_db, search_datasets
from app.services.analyzer import analyze_with_rules, detect_run_to_failure
from app.services.excel_importer import import_parsed_to_db, parse_xlsx_xml
from app.taxonomy import build_cjk_bigrams


def test_cjk_bigrams_and_rtf_negation_rules():
    bg = build_cjk_bigrams("滚动轴承C-MAPSS")
    assert "滚动" in bg and "轴承" in bg and "c-mapss" in bg and "cmapss" in bg

    assert detect_run_to_failure("人工单点缺陷，多负载；不是从健康到失效的退化序列。") == "no"
    assert detect_run_to_failure("人工/可控缺陷与多工况；不是 run-to-failure。") == "no"
    assert detect_run_to_failure("15 只滚动轴承的完整 run-to-failure 加速退化数据。") == "yes"
    assert detect_run_to_failure("带损伤的 endurance 采集；退化不是完全自然起裂。") == "partial"


def test_synonym_search_on_real_55_datasets(tmp_path: Path):
    db_file = tmp_path / "search.db"
    init_db(db_file)
    parsed = parse_xlsx_xml(DEFAULT_EXCEL_PATH)

    with db_session(db_file) as conn:
        import_parsed_to_db(conn, parsed)

        # Typo/alias '承轴' must match strictly bearing datasets (no battery/engine contamination)
        res_brg = search_datasets(conn, q="承轴")
        assert res_brg["total"] == 22
        assert all(it["domain"] == "轴承" for it in res_brg["items"])
        assert "轴承" in res_brg["synonym_hints"]
        assert len(res_brg["items"][0]["match_reasons"]) >= 1
        assert any(r["via_synonym"] for r in res_brg["items"][0]["match_reasons"])

        # Exact match mode disables synonym expansion
        res_exact = search_datasets(conn, q="承轴", exact_match=True)
        assert res_exact["total"] == 0
        assert "轴承" in res_exact["synonym_hints"]

        # 2-char Chinese query '轴承'
        res_brg2 = search_datasets(conn, q="轴承")
        assert res_brg2["total"] >= 22

        # '磷酸铁锂' -> matches LFP datasets (BEEP, HUST)
        res_lfp = search_datasets(conn, q="磷酸铁锂")
        names_lfp = [it["name"] for it in res_lfp["items"]]
        assert any("BEEP" in n or "HUST" in n for n in names_lfp)

        # '剩余寿命' -> matches RUL datasets across domains
        res_rul = search_datasets(conn, q="剩余寿命")
        assert res_rul["total"] >= 15

        # 'FEMTO' -> matches PRONOSTIA / PHM 2012
        res_femto = search_datasets(conn, q="FEMTO")
        assert any("PRONOSTIA" in it["name"] or "PHM 2012" in it["name"] for it in res_femto["items"])

        # Facet filtering: non-RTF bearing datasets
        res_non_rtf = search_datasets(conn, domain="轴承", run_to_failure="no")
        assert res_non_rtf["total"] >= 8
        assert all(it["run_to_failure"] == "no" for it in res_non_rtf["items"])


def test_rule_analyzer_produces_bilingual_keywords():
    rec = {
        "domain": "电池",
        "name": "BEEP structured data",
        "summary": "斯坦福/MIT 124只LFP/石墨电芯在72种快充策略下循环，含电压、容量、温度和内阻。",
        "purpose_or_notes": "早期寿命预测、快充策略比较",
        "g_semantics": "用途说明",
        "primary_url": "https://data.matr.io/1/projects/5c48dd2bc625d700019f3204",
        "size_raw": "26GB",
    }
    res = analyze_with_rules(rec)
    assert res["run_to_failure"] == "yes"
    assert "磷酸铁锂" in res["keywords_zh"]
    assert "LFP" in res["keywords_en"]
    assert "早期循环寿命预测" in res["tasks"]


def test_signal_and_task_tagging_no_false_crosstalk():
    bat_rec = {
        "domain": "电池",
        "name": "Cycle protocol condition test",
        "summary": "NMC cell cycle test under operating condition and protocol, voltage current temperature, 75% SOC window.",
        "purpose_or_notes": "退化轨迹预测",
    }
    bat_res = analyze_with_rules(bat_rec)
    assert "缸压/排放/扭振" not in bat_res["signals"]
    assert "SOC估计" not in bat_res["tasks"]  # SOC window != SOC estimation

    brg_rec = {
        "domain": "轴承",
        "name": "Paderborn Motor Current Bearing",
        "summary": "滚动轴承振动和电机电流条件监测数据，多工况。",
        "purpose_or_notes": "主要是条件监测快照，不是完整连续全寿命轨迹。",
    }
    brg_res = analyze_with_rules(brg_rec)
    assert brg_res["run_to_failure"] == "no"
    assert "RUL预测" not in brg_res["tasks"]
    assert "退化建模" not in brg_res["tasks"]
    assert "电机电流" in brg_res["signals"]
    assert "电压/电流" not in brg_res["signals"]
    assert "缸压/排放/扭振" not in brg_res["signals"]

    eng_rec = {
        "domain": "发动机",
        "name": "CAFUC2 Anomaly Dataset",
        "summary": "通用航空多机型多变量飞行时序数据，异常检测。",
        "purpose_or_notes": "无寿命终点，不适合作为纯RUL数据集。",
    }
    eng_res = analyze_with_rules(eng_rec)
    assert eng_res["run_to_failure"] == "no"
    assert "RUL预测" not in eng_res["tasks"]
    assert "异常检测" in eng_res["tasks"]
    assert "SOH估计" not in eng_res["tasks"]


def test_refined_rtf_and_task_regression_cases():
    # NGAFID -> partial via 非计划维修事件 despite 不能直接当作标准RUL
    ngafid = analyze_with_rules({
        "domain": "发动机",
        "name": "NGAFID",
        "summary": "真实通航飞行记录，2,111次非计划维修事件。",
        "purpose_or_notes": "维修需求预测，不能直接当作标准RUL标签。",
    })
    assert ngafid["run_to_failure"] == "partial"

    # UCI #9 CBM -> 健康指标/状态评估
    uci_cbm = analyze_with_rules({
        "domain": "发动机",
        "name": "UCI 船舶推进燃气轮机CBM数据集",
        "summary": "含压缩机和涡轮退化系数，可用于异常检测。",
        "purpose_or_notes": "退化预测、CBM、异常检测",
    })
    assert "健康指标/状态评估" in uci_cbm["tasks"]
    assert "异常检测" in uci_cbm["tasks"]

    # Paderborn -> 故障诊断 + 迁移学习/域泛化, RTF=no
    paderborn = analyze_with_rules({
        "domain": "轴承",
        "name": "Paderborn 轴承数据中心",
        "summary": "健康、人工损伤和真实损伤轴承的条件监测数据；是诊断/迁移学习常用基准。",
        "purpose_or_notes": "主要是条件监测快照，不是完整连续全寿命轨迹。",
    })
    assert paderborn["run_to_failure"] == "no"
    assert "故障诊断" in paderborn["tasks"]
    assert "迁移学习/域泛化" in paderborn["tasks"]

    # PRONOSTIA -> RUL预测 + 退化建模
    pronostia = analyze_with_rules({
        "domain": "轴承",
        "name": "IEEE PHM 2012 / FEMTO-ST PRONOSTIA 轴承数据集",
        "summary": "PRONOSTIA 平台的轴承加速寿命试验数据。",
        "purpose_or_notes": "常用于 RUL 预测评测。",
    })
    assert pronostia["run_to_failure"] == "yes"
    assert "RUL预测" in pronostia["tasks"]
    assert "退化建模" in pronostia["tasks"]
