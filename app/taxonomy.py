"""PHM domain taxonomy, controlled facets, synonym expansion, and CJK bigram tokenization."""

from __future__ import annotations

import re
from typing import Iterable

_CJK_RE = re.compile(r"[\u4e00-\u9fff]+")
_ASCII_TOKEN_RE = re.compile(r"[A-Za-z0-9]+(?:[-_.+][A-Za-z0-9]+)*")

SYNONYM_GROUPS: list[list[str]] = [
    ["承轴", "轴承", "滚动轴承", "球轴承", "针式轴承", "bearing", "rolling bearing"],
    ["剩余寿命", "剩余使用寿命", "全寿命", "寿命预测", "RUL", "remaining useful life", "run-to-failure", "run to failure"],
    ["健康状态", "SOH", "容量衰减", "容量退化", "capacity fade", "state of health"],
    ["荷电状态", "SOC", "state of charge"],
    ["磷酸铁锂", "LFP", "LiFePO4"],
    ["三元", "NMC", "NCM", "NCA", "NMC811"],
    ["阻抗", "电化学阻抗谱", "EIS", "impedance"],
    ["涡扇", "涡扇发动机", "turbofan", "C-MAPSS", "CMAPSS", "N-CMAPSS"],
    ["涡轴", "涡轴发动机", "turboshaft"],
    ["燃气轮机", "gas turbine", "CBM"],
    ["柴油发动机", "柴油机", "diesel"],
    ["航空发动机", "喷气发动机", "发动机", "aero engine", "jet engine", "engine"],
    ["锂电池", "锂离子电池", "电池", "电芯", "battery", "lithium-ion", "18650", "21700"],
    ["FEMTO", "PRONOSTIA", "PHM 2012", "PHM2012"],
    ["西交", "XJTU", "XJTU-SY"],
    ["华科", "HUST", "HUSTbearing"],
    ["马里兰", "CALCE"],
    ["牛津", "Oxford", "ORA"],
    ["斯坦福", "MIT", "BEEP", "TRI"],
    ["辛辛那提", "IMS"],
    ["凯斯西储", "CWRU"],
    ["江南大学", "JNU"],
    ["东南大学", "SEU", "DDS"],
    ["帕德博恩", "Paderborn"],
    ["渥太华", "Ottawa"],
    ["变转速", "时变转速", "变速", "variable speed", "非平稳"],
    ["变工况", "多工况", "变载", "variable operating condition", "cross-condition"],
    ["故障诊断", "fault diagnosis", "FDI"],
    ["异常检测", "异常预警", "anomaly detection"],
    ["迁移学习", "域泛化", "域适应", "transfer learning", "domain generalization", "domain adaptation"],
    ["快充", "fast charging", "fast-charging"],
    ["日历老化", "calendar aging"],
    ["循环老化", "cycle aging", "cycling"],
    ["系统辨识", "system identification", "数字孪生", "digital twin"],
    ["不确定性", "不确定性量化", "uncertainty"],
    ["健康指标/状态评估", "健康指标", "健康评估", "HI", "EHM", "扭矩裕度"],
    ["早期循环寿命预测", "早期寿命预测", "早期寿命"],
    ["维护决策/机队管理", "维护计划", "维护窗口", "机队", "检修优先级", "维修需求", "维修事件"],
]

CONTROLLED_TASKS: list[str] = [
    "RUL预测",
    "退化建模",
    "迁移学习/域泛化",
    "不确定性量化",
    "SOH估计",
    "SOC估计",
    "早期循环寿命预测",
    "健康指标/状态评估",
    "故障诊断",
    "异常检测",
    "系统辨识/数字孪生",
    "维护决策/机队管理",
]

CONTROLLED_SIGNALS: list[str] = [
    "电压/电流",
    "容量/内阻",
    "EIS阻抗",
    "温度",
    "气路/热力学参数",
    "缸压/排放/扭振",
    "振动加速度",
    "电机电流",
    "转速",
    "载荷/扭矩/功率",
]

DOMAIN_SIGNAL_MAP: dict[str, list[str]] = {
    "电池": ["电压/电流", "容量/内阻", "EIS阻抗", "温度"],
    "发动机": ["气路/热力学参数", "缸压/排放/扭振", "转速", "载荷/扭矩/功率", "温度"],
    "轴承": ["振动加速度", "转速", "载荷/扭矩/功率", "电机电流", "温度"],
}

DOMAIN_TASK_MAP: dict[str, list[str]] = {
    "电池": [
        "RUL预测",
        "退化建模",
        "SOH估计",
        "SOC估计",
        "早期循环寿命预测",
        "迁移学习/域泛化",
        "不确定性量化",
    ],
    "发动机": [
        "RUL预测",
        "退化建模",
        "健康指标/状态评估",
        "故障诊断",
        "异常检测",
        "系统辨识/数字孪生",
        "维护决策/机队管理",
        "迁移学习/域泛化",
        "不确定性量化",
    ],
    "轴承": [
        "RUL预测",
        "退化建模",
        "健康指标/状态评估",
        "故障诊断",
        "异常检测",
        "迁移学习/域泛化",
        "不确定性量化",
    ],
}

TASK_ALLOWED_RTF: dict[str, list[str]] = {
    "RUL预测": ["yes", "partial"],
    "退化建模": ["yes", "partial"],
    "早期循环寿命预测": ["yes"],
}

SIZE_TIER_LABELS: dict[str, str] = {
    "light": "轻量 (<50 MB)",
    "medium": "中等 (50 MB–1 GB)",
    "large": "大型 (1–10 GB)",
    "xlarge": "超大型 (>10 GB)",
    "unknown": "未知大小",
}

RUN_TO_FAILURE_LABELS: dict[str, str] = {
    "yes": "全寿命退化 (Run-to-Failure)",
    "partial": "部分退化 / 现场演化",
    "no": "非全寿命（工况测试/故障快照/系统辨识）",
    "unknown": "未知",
}

DOMAIN_RTF_LABELS: dict[str, dict[str, str]] = {
    "电池": {
        "yes": "全寿命循环/日历老化 (Run-to-Failure)",
        "no": "短时工况 / HPPC 特性测试",
    },
    "轴承": {
        "yes": "全寿命加速退化 (Run-to-Failure)",
        "partial": "部分演化 / 预置损伤耐久 / 现场片段",
        "no": "人工/定点离散故障快照",
    },
    "发动机": {
        "yes": "全寿命退化轨迹 (Run-to-Failure)",
        "partial": "现场长期演化 / 维修事件 / 退化趋势",
        "no": "稳态快照 / 故障诊断 / 系统辨识（非全寿命）",
    },
}


def build_cjk_bigrams(text: str) -> str:
    """Emit space-separated ASCII tokens and overlapping CJK 2-grams for FTS5 indexing."""
    if not text:
        return ""
    tokens: list[str] = []
    for match in _ASCII_TOKEN_RE.finditer(text):
        tok = match.group(0).lower()
        tokens.append(tok)
        # Also split hyphen/dot compounds so 'C-MAPSS' matches 'cmapss' and 'mapss'
        if "-" in tok or "." in tok or "+" in tok:
            parts = re.split(r"[-_.+]+", tok)
            tokens.extend(p for p in parts if len(p) >= 2)
            tokens.append(re.sub(r"[-_.+]+", "", tok))
    for match in _CJK_RE.finditer(text):
        run = match.group(0)
        if len(run) == 1:
            tokens.append(run)
        else:
            for i in range(len(run) - 1):
                tokens.append(run[i : i + 2])
            if len(run) <= 6:
                tokens.append(run)
    # Deduplicate preserving order
    seen: set[str] = set()
    unique: list[str] = []
    for t in tokens:
        if t and t not in seen:
            seen.add(t)
            unique.append(t)
    return " ".join(unique)


def normalize_alias_key(text: str) -> str:
    """Normalize a term for case-insensitive synonym lookup."""
    return re.sub(r"[\s\-_]+", "", text.strip().lower())


def expand_query_synonyms(
    query: str, custom_groups: Iterable[list[str]] | None = None
) -> tuple[list[str], list[str]]:
    """
    Expand a user search query with PHM domain synonyms.

    Returns (all_search_terms, matched_synonym_hints).
    """
    raw = query.strip()
    if not raw:
        return [], []

    groups = list(SYNONYM_GROUPS)
    if custom_groups:
        groups.extend(custom_groups)

    # Split whitespace-separated clauses
    raw_terms = [t.strip() for t in re.split(r"\s+", raw) if t.strip()]
    expanded: list[str] = []
    hints: list[str] = []
    seen_norm: set[str] = set()

    def add_term(term: str, is_hint: bool = False) -> None:
        norm = term.strip().lower()
        if not norm or norm in seen_norm:
            return
        seen_norm.add(norm)
        expanded.append(term.strip())
        if is_hint:
            hints.append(term.strip())

    for term in raw_terms:
        add_term(term, is_hint=False)
        norm_term = normalize_alias_key(term)
        for group in groups:
            group_norms = [normalize_alias_key(g) for g in group]
            # Exact alias match or substring match for >=2 chars CJK/ASCII
            hit = False
            for gn in group_norms:
                if not gn:
                    continue
                if norm_term == gn or (len(norm_term) >= 2 and (norm_term in gn or gn in norm_term)):
                    hit = True
                    break
            if hit:
                for g in group:
                    add_term(g, is_hint=(normalize_alias_key(g) != norm_term))

    return expanded, hints[:12]
