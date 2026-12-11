"""Export helpers for Markdown, CSV (UTF-8 BOM), and BibTeX."""

from __future__ import annotations

import csv
import io
from typing import Any

from app.taxonomy import RUN_TO_FAILURE_LABELS


def export_markdown(items: list[dict[str, Any]]) -> str:
    if not items:
        return "# PHM 数据集导出\n\n（未选中任何数据集）\n"

    lines: list[str] = [
        "# PHM 数据集知识库对比与导出报告",
        "",
        f"共导出 **{len(items)}** 个数据集。",
        "",
        "## 横向对比矩阵",
        "",
        "| 领域 | 数据集名称 | 细分对象 | PHM任务 | 全寿命(RTF) | 体积 | 信号模态 | 平台 | 负责人 |",
        "| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |",
    ]
    for it in items:
        tasks = " / ".join(it.get("tasks") or [])
        signals = " / ".join(it.get("signals") or [])
        rtf = RUN_TO_FAILURE_LABELS.get(it.get("run_to_failure", "unknown"), it.get("run_to_failure", ""))
        name_link = f"[{it['name']}]({it['primary_url']})" if it.get("primary_url") else it["name"]
        lines.append(
            f"| {it['domain']} | {name_link} | {it.get('sub_object', '')} | {tasks} | {rtf} | "
            f"{it.get('size_raw', '')} | {signals} | {it.get('source_platform', '')} | {it.get('custodian', '')} |"
        )

    lines.extend(["", "## 详细档案", ""])
    for it in items:
        lines.append(f"### [{it['domain']}] {it['name']}")
        lines.append("")
        lines.append(f"- **简介**：{it.get('summary', '')}")
        lines.append(f"- **{it.get('g_semantics', '用途说明')}**：{it.get('purpose_or_notes', '')}")
        lines.append(f"- **体积**：{it.get('size_raw', '')}（可信度：{it.get('size_confidence', 'unknown')}）")
        lines.append(f"- **中文检索词**：{', '.join(it.get('keywords_zh') or [])}")
        lines.append(f"- **英文检索词**：{', '.join(it.get('keywords_en') or [])}")
        lines.append(f"- **核心亮点**：{it.get('analysis_highlights', '')}")
        lines.append(f"- **科研坑点与提醒**：{it.get('pitfalls', '')}")
        if it.get("links"):
            link_str = " ; ".join(
                f"{(l['label'] + ': ') if l['label'] else ''}{l['url']}" for l in it["links"]
            )
            lines.append(f"- **链接**：{link_str}")
        lines.append("")
    return "\n".join(lines)


def export_csv(items: list[dict[str, Any]]) -> bytes:
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "ID", "领域", "原表序号", "数据集名称", "细分对象", "PHM任务", "物理信号",
            "是否全寿命(RTF)", "原始体积", "最大估算字节", "格式", "工况", "G列语义",
            "用途/备注", "中文关键词", "英文关键词", "主链接", "负责人", "实测状态",
        ]
    )
    for it in items:
        writer.writerow(
            [
                it["id"],
                it["domain"],
                it.get("source_seq") or "",
                it["name"],
                it.get("sub_object", ""),
                "; ".join(it.get("tasks") or []),
                "; ".join(it.get("signals") or []),
                it.get("run_to_failure", "unknown"),
                it.get("size_raw", ""),
                it.get("size_bytes_max") or "",
                it.get("data_format", ""),
                it.get("operating_conditions", ""),
                it.get("g_semantics", ""),
                it.get("purpose_or_notes", ""),
                "; ".join(it.get("keywords_zh") or []),
                "; ".join(it.get("keywords_en") or []),
                it.get("primary_url", ""),
                it.get("custodian", ""),
                it.get("verification_status", "metadata_only"),
            ]
        )
    return buf.getvalue().encode("utf-8-sig")


def export_bibtex(items: list[dict[str, Any]]) -> str:
    blocks = [it.get("bibtex", "").strip() for it in items if it.get("bibtex", "").strip()]
    return "\n\n".join(blocks) + ("\n" if blocks else "")
