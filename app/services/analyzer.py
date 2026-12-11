"""Dual-track PHM dataset analyzer (local deterministic rule engine + env-driven OpenAI-compatible LLM)."""

from __future__ import annotations

import json
import re
from typing import Any
from urllib.parse import urlparse

import httpx

from app.config import get_llm_env_config
from app.services.llm_client import is_local_llm_url, normalize_llm_base_url
from app.taxonomy import DOMAIN_TASK_MAP

_NEGATIVE_RTF_PATTERNS = (
    "不是 run-to-failure",
    "非 run-to-failure",
    "不是连续退化过程",
    "不是连续退化",
    "不是完整寿命退化",
    "不是完整连续全寿命",
    "不是完整 run-to-failure",
    "不是运行至失效轨迹",
    "不是从健康到失效",
    "不能直接用于rul",
    "不能直接当作标准rul",
    "无寿命终点",
    "不含自然退化过程或rul标签",
    "定点故障状态",
    "不适合作为纯rul数据集",
    "巡航工况快照",
    "扭矩裕度衡量健康状态",
    "动态响应建模",
    "hppc测试",
    "压缩机和涡轮退化系数",
)

_PARTIAL_RTF_PATTERNS = (
    "带损伤的 endurance",
    "退化不是完全自然起裂",
    "发展中故障",
    "正常与故障演化片段",
    "间接反映涡轮性能退化趋势",
    "非计划维修事件",
)

_POSITIVE_RTF_PATTERNS = (
    "run-to-failure",
    "运行至失效",
    "运行到失效",
    "全寿命",
    "加速老化",
    "加速寿命",
    "加速退化",
    "循环老化",
    "容量衰减至失效",
    "多变量退化序列",
    "剩余循环",
    "寿命预测",
    "寿命约",
    "循环退化",
    "rul预测",
    "rul估计",
    "eol与rul",
    "寿命泛化",
)

_NEGATED_CLAUSE_MARKERS = (
    "不是",
    "非 run",
    "非run",
    "不能直接",
    "不适合",
    "无寿命终点",
    "不含自然退化",
    "定点故障状态",
    "隐藏真实rul",
)

_STOPWORDS_EN = {
    "the", "and", "for", "with", "from", "data", "dataset", "datasets", "set",
    "part", "using", "based", "under", "test", "tests", "study", "model",
}


def infer_platform(url: str) -> str:
    if not url:
        return "未知来源"
    host = urlparse(url).netloc.lower()
    if "amazonaws.com" in host or "nasa.gov" in host:
        return "NASA / AWS S3"
    if "zenodo.org" in host:
        return "Zenodo Sandbox" if "sandbox" in host else "Zenodo"
    if "mendeley.com" in host:
        return "Mendeley Data"
    if "github.com" in host:
        return "GitHub"
    if "archive.ics.uci.edu" in host:
        return "UCI Repository"
    if "figshare.com" in host:
        return "Figshare"
    if "huggingface.co" in host:
        return "HuggingFace"
    if "calce.umd.edu" in host:
        return "UMD CALCE"
    if "ora.ox.ac.uk" in host:
        return "Oxford ORA"
    if "matr.io" in host:
        return "TRI / Matr.io"
    if "rwth-aachen.de" in host:
        return "RWTH Aachen"
    if "drive.google.com" in host:
        return "Google Drive"
    if "case.edu" in host:
        return "CWRU"
    if "uni-paderborn.de" in host:
        return "Paderborn Univ"
    if "mfpt.org" in host:
        return "MFPT"
    if "biaowang.tech" in host:
        return "XJTU-SY Mirror"
    return host or "Web"


def detect_run_to_failure(text: str, domain: str = "") -> str:
    lower = text.lower()
    if any(p in lower for p in _PARTIAL_RTF_PATTERNS):
        return "partial"
    if any(p in lower for p in _NEGATIVE_RTF_PATTERNS):
        return "no"
    if any(p in lower for p in _POSITIVE_RTF_PATTERNS):
        return "yes"
    if "故障诊断" in text or "故障分类" in text or "人工缺陷" in text or "人工单点缺陷" in text:
        return "no"
    return "unknown"


def _strip_negated_clauses(text: str) -> str:
    clauses = re.split(r"[；;。！？\n]+", text)
    kept: list[str] = []
    for cl in clauses:
        sub_clauses = re.split(r"[，,]", cl)
        for sub in sub_clauses:
            low = sub.lower()
            if any(m in low for m in _NEGATED_CLAUSE_MARKERS):
                continue
            if sub.strip():
                kept.append(sub.strip())
    return "\n".join(kept)


def _extract_sub_object(domain: str, text: str) -> str:
    rules = [
        ("18650", "18650锂离子电池"),
        ("21700", "21700锂离子电池"),
        ("软包", "软包锂聚合物电池"),
        ("锂聚合物", "锂聚合物电池"),
        ("涡扇", "涡扇发动机"),
        ("turbofan", "涡扇发动机"),
        ("涡轴", "直升机涡轴发动机"),
        ("燃气轮机", "燃气轮机"),
        ("柴油发动机", "柴油发动机"),
        ("活塞发动机", "通用航空活塞发动机"),
        ("针式轴承", "摆动针式轴承"),
        ("调心球轴承", "双列调心球轴承"),
        ("球轴承", "滚动球轴承"),
        ("滚动轴承", "滚动轴承"),
    ]
    lower = text.lower()
    for pat, label in rules:
        if pat in lower:
            return label
    if domain == "电池":
        return "锂离子电池"
    if domain == "发动机":
        return "航空/工业发动机"
    if domain == "轴承":
        return "工业轴承"
    return domain


def _extract_tasks(domain: str, text: str, rtf: str) -> list[str]:
    positive_text = _strip_negated_clauses(text)
    lower = positive_text.lower()
    tasks: list[str] = []

    def _add(t: str) -> None:
        if t not in tasks:
            tasks.append(t)

    # 1. RUL & degradation (strictly prohibited when rtf == "no")
    if rtf in ("yes", "partial"):
        if any(k in lower for k in ("rul", "剩余寿命", "剩余循环", "eol", "寿命预测", "寿命泛化", "run-to-failure", "全寿命", "退化轨迹预测", "寿命建模")):
            _add("RUL预测")
        if any(k in lower for k in ("退化", "老化", "演化", "degradation", "aging", "run-to-failure", "全寿命", "寿命预测", "加速寿命", "寿命泛化", "性能随航班的变化趋势")):
            _add("退化建模")

    # 2. Battery-exclusive tasks
    if domain == "电池":
        if any(k in lower for k in ("soh", "容量衰减", "容量预测", "容量/阻抗", "健康指标", "健康状态")):
            _add("SOH估计")
        if any(k in lower for k in ("soc估计", "soc/soh", "soh/soc", "荷电状态")):
            _add("SOC估计")
        if rtf == "yes" and "早期寿命" in lower:
            _add("早期循环寿命预测")

    # 3. Engine & Bearing shared tasks (never assigned to Battery)
    if domain != "电池":
        if any(k in lower for k in ("健康指标", "健康评估", "健康状态估计", "扭矩裕度", "健康管理", "退化阶段", "退化系数", "退化预测")) or _has_token(lower, "cbm"):
            _add("健康指标/状态评估")
        if any(k in lower for k in ("故障诊断", "故障分类", "故障检测", "fdi", "fault", "剥落", "内圈", "外圈", "滚动体", "复合故障", "缺陷", "严重度", "快速诊断", "多模态诊断", "热故障", "诊断/", "诊断基准", "人工损伤", "真实损伤")):
            _add("故障诊断")
        if any(k in lower for k in ("异常检测", "异常预警", "早期故障检测", "早期预警", "anomaly")):
            _add("异常检测")

    # 4. Engine-exclusive tasks
    if domain == "发动机":
        if any(k in lower for k in ("系统辨识", "数字孪生", "代理模型", "动态响应")):
            _add("系统辨识/数字孪生")
        if any(k in lower for k in ("维护计划", "维护窗口", "机队", "检修优先级", "维修需求", "维修事件")):
            _add("维护决策/机队管理")

    # 5. Cross-domain auxiliary tasks
    if any(k in lower for k in ("迁移", "域泛化", "域适应", "跨工况", "跨协议", "跨化学体系", "跨机型", "跨数据集", "泛化")):
        _add("迁移学习/域泛化")
    if any(k in lower for k in ("不确定性", "置信度")):
        _add("不确定性量化")

    # Enforce strict domain allowlist if domain is registered
    allowed = DOMAIN_TASK_MAP.get(domain)
    if allowed is not None:
        tasks = [t for t in tasks if t in allowed]

    if not tasks:
        if rtf in ("yes", "partial"):
            tasks = ["退化建模"]
        elif domain == "电池":
            tasks = ["SOH估计"]
        elif domain in ("发动机", "轴承"):
            tasks = ["故障诊断"]
        else:
            tasks = ["退化建模"]
    return tasks


def _has_token(lower_text: str, kw: str) -> bool:
    if kw.isascii() and len(kw) <= 6:
        return bool(re.search(rf"(?<![a-z0-9]){re.escape(kw)}(?![a-z0-9])", lower_text))
    return kw in lower_text


def _extract_signals(domain: str, text: str) -> list[str]:
    lower = text.lower()
    signals: list[str] = []

    def _add(sig: str) -> None:
        if sig not in signals:
            signals.append(sig)

    if domain == "电池":
        # Standard battery cycling/HPPC datasets provide voltage & current curves
        _add("电压/电流")
        if any(_has_token(lower, k) for k in ("容量", "内阻")):
            _add("容量/内阻")
        if any(_has_token(lower, k) for k in ("阻抗", "eis")):
            _add("EIS阻抗")
        if any(_has_token(lower, k) for k in ("温度", "热")):
            _add("温度")
        return signals

    if domain == "轴承":
        # Standard bearing PHM testbeds record vibration acceleration
        _add("振动加速度")
        if "电机电流" in lower or "motor current" in lower:
            _add("电机电流")
        if any(_has_token(lower, k) for k in ("转速", "rpm", "变速", "升速", "降速")):
            _add("转速")
        if any(_has_token(lower, k) for k in ("载荷", "kn", "扭矩", "变载")):
            _add("载荷/扭矩/功率")
        if any(_has_token(lower, k) for k in ("温度",)):
            _add("温度")
        return signals

    if domain == "发动机":
        if any(_has_token(lower, k) for k in ("气路", "涡轮", "压气机", "燃气温度", "空速", "燃油", "传感器", "c-mapss")):
            _add("气路/热力学参数")
        if any(_has_token(lower, k) for k in ("缸压", "扭振", "排放", "co", "nox", "缸压力")):
            _add("缸压/排放/扭振")
        if any(_has_token(lower, k) for k in ("转速", "rpm", "轴转速")):
            _add("转速")
        if any(_has_token(lower, k) for k in ("扭矩", "功率", "推力", "负荷")):
            _add("载荷/扭矩/功率")
        if any(_has_token(lower, k) for k in ("温度", "热")):
            _add("温度")
        if not signals:
            _add("气路/热力学参数")
        return signals

    # Generic fallback for custom new domains
    if any(_has_token(lower, k) for k in ("振动", "加速度")):
        _add("振动加速度")
    if any(_has_token(lower, k) for k in ("转速", "rpm")):
        _add("转速")
    if any(_has_token(lower, k) for k in ("温度",)):
        _add("温度")
    if any(_has_token(lower, k) for k in ("扭矩", "功率", "载荷")):
        _add("载荷/扭矩/功率")
    return signals or ["振动加速度"]


def _extract_formats(text: str) -> str:
    lower = text.lower()
    found: list[str] = []
    for ext, label in (
        ("mat", ".mat"),
        ("csv", ".csv"),
        ("hdf5", ".h5"),
        ("h5", ".h5"),
        ("parquet", ".parquet"),
        ("pkl", ".pkl"),
        ("txt", ".txt"),
        ("zip", ".zip"),
    ):
        if ext in lower and label not in found:
            found.append(label)
    return " / ".join(found) if found else "待剖析确认"


def _extract_scale(text: str) -> str:
    patterns = [
        r"\d+(?:余)?[只颗块台组次个]\S{0,14}",
        r"\d+(?:,\d+)*(?:\s*万)?条记录",
        r"\d+(?:,\d+)*\s*个?样本",
        r"\d+\s*episodes\s*x\s*[\d,]+\s*flights",
        r"约?\s*\d+\s*种(?:工况|快充策略|充放电协议|故障|健康状态|化学体系)",
    ]
    hits: list[str] = []
    for pat in patterns:
        for m in re.finditer(pat, text, re.IGNORECASE):
            val = m.group(0).strip("，。；; ")
            if val not in hits:
                hits.append(val)
    return "；".join(hits[:4])


def _extract_conditions(text: str) -> str:
    hits: list[str] = []
    for pat in (
        r"\d+\s*[-~至]\s*\d+\s*rpm",
        r"\d+\s*rpm",
        r"\d+(?:\.\d+)?\s*kN",
        r"[-+]?\d+\s*(?:[-~至]\s*[-+]?\d+\s*)?°C",
        r"恒定载荷/转速",
        r"恒载恒速",
        r"时变转速",
        r"随机变速",
        r"变工况",
        r"多工况",
        r"快充策略",
        r"日历与循环老化",
        r"驾驶工况[^，。；]*",
    ):
        for m in re.finditer(pat, text, re.IGNORECASE):
            s = m.group(0).strip()
            if s not in hits:
                hits.append(s)
    return "；".join(hits[:5]) if hits else "见简介与原表说明"


def _synthesize_bibtex(record: dict[str, Any], platform: str) -> str:
    name = record.get("name", "PHM Dataset")
    url = record.get("primary_url", "")
    year_m = re.search(r"20\d{2}", name + " " + record.get("summary", ""))
    year = year_m.group(0) if year_m else "2025"
    key_ascii = re.sub(r"[^a-zA-Z0-9]+", "", name)[:18].lower() or "phmdataset"
    key = f"{key_ascii}{year}"
    return (
        f"@misc{{{key},\n"
        f"  title = {{{name}}},\n"
        f"  year = {{{year}}},\n"
        f"  howpublished = {{\\url{{{url}}}}},\n"
        f"  note = {{Domain: {record.get('domain', '')}; Source: {platform}}}\n"
        f"}}"
    )


def analyze_with_rules(
    record: dict[str, Any],
    extra_text: str = "",
    profile: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Deterministic PHM domain analyzer producing structured metadata, pitfalls, and keywords."""
    domain = record.get("domain", "")
    name = record.get("name", "")
    summary = record.get("summary", "")
    purpose = record.get("purpose_or_notes", "")
    primary_url = record.get("primary_url", "") or (
        record["links"][0]["url"] if record.get("links") else ""
    )

    full_text = "\n".join(x for x in [domain, name, summary, purpose, extra_text] if x)
    platform = infer_platform(primary_url)
    sub_object = _extract_sub_object(domain, full_text)
    rtf = detect_run_to_failure(full_text, domain=domain)
    tasks = _extract_tasks(domain, full_text, rtf)
    signals = _extract_signals(domain, full_text)
    data_format = _extract_formats(full_text)
    if profile and profile.get("extensions"):
        exts = sorted(profile["extensions"].keys())
        data_format = " / ".join(exts[:5])
    sample_scale = _extract_scale(full_text)
    operating_conditions = _extract_conditions(full_text)

    # Failure / EOL definition
    failure_def = ""
    for pat in (
        r"峰值加速度到\s*\d+\s*g\s*停止",
        r"温度/振动阈值终止",
        r"容量衰减至失效",
        r"EOL[^，。；]*",
        r"剩余循环[^，。；]*",
        r"扭矩裕度[^，。；]*",
    ):
        m = re.search(pat, full_text, re.IGNORECASE)
        if m:
            failure_def = m.group(0).strip()
            break
    if not failure_def:
        failure_def = "Run-to-Failure 退化终点" if rtf == "yes" else "离散故障类别/状态标签" if rtf == "no" else "以原数据集文档说明为准"

    # Aliases & bilingual keywords
    aliases: list[str] = []
    kw_zh: list[str] = [domain, sub_object, *tasks[:4], *signals[:3]]
    kw_en: list[str] = []

    alias_rules = [
        ("c-mapss", ["CMAPSS", "NASA Turbofan"]),
        ("pronostia", ["FEMTO", "PHM 2012", "IEEE PHM 2012"]),
        ("femto", ["PRONOSTIA", "PHM 2012"]),
        ("beep", ["MIT-Stanford", "TRI Fast-Charging"]),
        ("xjtu", ["XJTU-SY"]),
        ("cwru", ["Case Western Reserve Bearing"]),
        ("ims", ["Cincinnati IMS"]),
        ("calce", ["UMD CALCE"]),
        ("hust", ["HUST"]),
    ]
    lower_all = full_text.lower()
    for trigger, als in alias_rules:
        if trigger in lower_all:
            for a in als:
                if a not in aliases and a.lower() not in name.lower():
                    aliases.append(a)

    # Extract domain-specific Chinese & English keywords
    zh_candidates = [
        ("锂电池", "锂电池"), ("磷酸铁锂", "磷酸铁锂"), ("lfp", "磷酸铁锂"),
        ("ncm", "三元锂电"), ("nca", "NCA电池"), ("快充", "快充策略"),
        ("阻抗", "电化学阻抗谱"), ("日历老化", "日历老化"), ("涡扇", "涡扇发动机"),
        ("涡轴", "涡轴发动机"), ("燃气轮机", "燃气轮机"), ("柴油", "柴油发动机"),
        ("滚动轴承", "滚动轴承"), ("针式轴承", "针式轴承"), ("变速", "变转速"),
        ("变载", "变载荷"), ("多工况", "多工况"), ("迁移", "跨工况迁移"),
        ("剥落", "轴承剥落"), ("复合故障", "复合故障"), ("早期", "早期退化/故障"),
        ("数字孪生", "数字孪生"), ("健康指标", "健康指标HI"),
    ]
    for pat, label in zh_candidates:
        if pat in lower_all and label not in kw_zh:
            kw_zh.append(label)

    if rtf == "yes":
        kw_zh.append("全寿命退化")
        kw_en.append("run-to-failure")
    elif rtf == "no":
        kw_zh.append("故障状态分类")
        kw_en.append("fault classification")

    if domain == "电池":
        kw_en.extend(["battery", "lithium-ion"])
    elif domain == "发动机":
        kw_en.extend(["engine", "prognostics"])
    elif domain == "轴承":
        kw_en.extend(["bearing", "vibration"])

    for tok in re.findall(r"[A-Za-z][A-Za-z0-9\-+]{1,20}", name + " " + summary + " " + purpose):
        low = tok.lower()
        if low in _STOPWORDS_EN or low.startswith("http"):
            continue
        if tok not in kw_en and len(kw_en) < 12:
            kw_en.append(tok)

    for task in tasks:
        if task == "RUL预测" and "RUL" not in kw_en:
            kw_en.append("RUL")
        elif task == "SOH估计" and "SOH" not in kw_en:
            kw_en.append("SOH")
        elif task == "故障诊断" and "fault diagnosis" not in kw_en:
            kw_en.append("fault diagnosis")
        elif task == "异常检测" and "anomaly detection" not in kw_en:
            kw_en.append("anomaly detection")

    kw_zh = list(dict.fromkeys(x for x in kw_zh if x))[:12]
    kw_en = list(dict.fromkeys(x for x in kw_en if x))[:12]

    # Highlights & Pitfalls
    highlights_parts = [
        f"所属领域为【{domain}】（细分：{sub_object}），核心适用任务为 {' / '.join(tasks)}。",
    ]
    if sample_scale:
        highlights_parts.append(f"样本规模：{sample_scale}。")
    if purpose:
        highlights_parts.append(f"原表{record.get('g_semantics', '用途说明')}：{purpose}")

    pitfalls_parts: list[str] = []
    if rtf == "no":
        pitfalls_parts.append("【非连续全寿命预警】该数据集为离散故障状态/人工缺陷或无寿命终点数据，不可直接构造 RUL 标签。")
    elif rtf == "partial":
        pitfalls_parts.append("【非标准自然退化】含人工预置损伤或需结合事件说明筛选，构造 RUL 标签前须核对退化起裂条件。")
    if domain in ("电池", "轴承", "发动机") and rtf == "yes":
        pitfalls_parts.append("【防数据泄漏提醒】划分训练/测试集时须严格按电芯/轴承/发动机实体整条轨迹隔离，严禁同实体时间步随机混洗。")
    if "sandbox" in primary_url.lower():
        pitfalls_parts.append("【托管稳定性警告】当前托管于 Zenodo Sandbox 测试环境，下载后请校验哈希并做好本地备份。")
    if "github.com" in primary_url.lower() and "确认" in (record.get("size_raw") or ""):
        pitfalls_parts.append("【仓库内容待核实】原表标注需确认仓库内是否包含完整原始数据文件（部分 GitHub 仓库仅含脚本或外部网盘链接）。")
    if "隐藏真实rul" in lower_all:
        pitfalls_parts.append("【竞赛盲测说明】测试集真实 RUL 默认隐藏，适合提交评估或仅在训练集内部做交叉验证。")
    if not pitfalls_parts:
        pitfalls_parts.append("使用前建议核对传感器采样频率、缺失值及工况切换边界，避免跨工况分布泄漏。")

    tags = list(dict.fromkeys([domain, *tasks[:3], f"RTF:{rtf}", platform]))

    return {
        "source_platform": platform,
        "aliases": aliases,
        "sub_object": sub_object,
        "tasks": tasks,
        "signals": signals,
        "operating_conditions": operating_conditions,
        "run_to_failure": rtf,
        "data_format": data_format,
        "sample_scale": sample_scale,
        "failure_definition": failure_def,
        "analysis_highlights": " ".join(highlights_parts),
        "pitfalls": " ".join(pitfalls_parts),
        "analysis_source": "rule",
        "bibtex": _synthesize_bibtex(record, platform),
        "keywords_zh": kw_zh,
        "keywords_en": kw_en,
        "tags": tags,
    }


def analyze_with_llm(
    record: dict[str, Any],
    extra_text: str = "",
    profile: dict[str, Any] | None = None,
) -> tuple[dict[str, Any], str]:
    """
    Use an OpenAI-compatible chat completion API (strictly configured via env/.env)
    to analyze a PHM dataset. Falls back cleanly to analyze_with_rules on any error.

    Returns (analysis_dict, status_message).
    """
    baseline = analyze_with_rules(record, extra_text=extra_text, profile=profile)
    cfg = get_llm_env_config()
    raw_base_url = str(cfg["base_url"]).rstrip("/")
    base_url, _ = normalize_llm_base_url(raw_base_url)
    api_key = str(cfg["api_key"])
    model = str(cfg["model"])
    timeout = float(cfg["timeout"])

    if not (base_url and model and (api_key or is_local_llm_url(base_url))):
        return baseline, "LLM 未配置（请在 .env 中设置 LLM_BASE_URL / LLM_API_KEY / LLM_MODEL），已使用本地 PHM 规则引擎分析。"

    endpoint = f"{base_url}/chat/completions" if not base_url.endswith("/chat/completions") else base_url
    context_payload = {
        "domain": record.get("domain", ""),
        "name": record.get("name", ""),
        "summary": record.get("summary", ""),
        "purpose_or_notes": record.get("purpose_or_notes", ""),
        "size_raw": record.get("size_raw", ""),
        "primary_url": record.get("primary_url", ""),
        "extra_text_excerpt": extra_text[:4500],
        "profile_summary": {k: profile.get(k) for k in ("total_files", "extensions", "sample_columns", "mat_variables")}
        if profile
        else {},
    }

    system_prompt = (
        "你是 PHM（故障预测与健康管理）领域的资深科研数据工程师。请根据提供的公开数据集信息，"
        "严格输出 JSON 对象（不要输出 Markdown 代码块），字段包括："
        "sub_object (str), tasks (list[str]), signals (list[str]), operating_conditions (str), "
        "run_to_failure ('yes'|'no'|'partial'|'unknown'), data_format (str), sample_scale (str), "
        "failure_definition (str), analysis_highlights (str), pitfalls (str), "
        "aliases (list[str]), keywords_zh (list[str], 6-12个中文检索词), keywords_en (list[str], 6-12个英文检索词)。"
    )

    headers: dict[str, str] = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    try:
        with httpx.Client(timeout=timeout) as client:
            resp = client.post(
                endpoint,
                headers=headers,
                json={
                    "model": model,
                    "temperature": 0.2,
                    "messages": [
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": json.dumps(context_payload, ensure_ascii=False)},
                    ],
                },
            )
            resp.raise_for_status()
            body = resp.json()
            content = body["choices"][0]["message"]["content"].strip()
            # Strip optional markdown fences
            if content.startswith("```"):
                content = re.sub(r"^```(?:json)?\s*|\s*```$", "", content, flags=re.DOTALL).strip()
            parsed = json.loads(content)

        merged = {**baseline}
        for key in (
            "sub_object", "operating_conditions", "data_format", "sample_scale",
            "failure_definition", "analysis_highlights", "pitfalls",
        ):
            if isinstance(parsed.get(key), str) and parsed[key].strip():
                merged[key] = parsed[key].strip()
        for list_key in ("tasks", "signals", "aliases", "keywords_zh", "keywords_en"):
            val = parsed.get(list_key)
            if isinstance(val, list) and val:
                merged[list_key] = [str(x).strip() for x in val if str(x).strip()][:14]
        if parsed.get("run_to_failure") in ("yes", "no", "partial", "unknown"):
            merged["run_to_failure"] = parsed["run_to_failure"]
        merged["analysis_source"] = "llm"
        merged["tags"] = list(dict.fromkeys([record.get("domain", ""), *merged["tasks"][:3], f"RTF:{merged['run_to_failure']}", merged["source_platform"]]))
        return merged, f"已使用 LLM ({model}) 完成深度分析。"
    except Exception as exc:
        return baseline, f"LLM 调用失败（{type(exc).__name__}: {exc}），已自动降级为本地 PHM 规则引擎分析。"
