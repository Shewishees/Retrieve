"""Pure XML Excel (.xlsx) and CSV importer resilient to Tencent Office / WPS non-standard styles."""

from __future__ import annotations

import csv
import io
import re
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any

_MAIN_NS = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
_REL_NS = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
_NS = {"m": _MAIN_NS, "r": _REL_NS}

_URL_RE = re.compile(r"https?://[^\s<>\"'\]）)]+", re.IGNORECASE)
_DOMAIN_OWNER_RE = re.compile(r"^(.+?)（领域负责人：(.+?)）$")
_SIZE_TOKEN_RE = re.compile(
    r"(?:(训练|测试|验证|完整|整镜像|数据本体镜像|压缩包|页面标|合计)\s*[:：]?\s*)?"
    r"(?:(约|大约)\s*)?"
    r"(\d+(?:\.\d+)?)\s*(TiB|GiB|MiB|KiB|TB|GB|MB|KB)\b",
    re.IGNORECASE,
)

_UNIT_MULTIPLIERS = {
    "KB": 1000,
    "MB": 1000**2,
    "GB": 1000**3,
    "TB": 1000**4,
    "KIB": 1024,
    "MIB": 1024**2,
    "GIB": 1024**3,
    "TIB": 1024**4,
}


def _col_from_ref(ref: str) -> str:
    return "".join(ch for ch in ref if ch.isalpha()).upper()


def parse_domain_cell(raw_a: str) -> tuple[str, str]:
    """Parse '电池（领域负责人：赵蕾开）' -> ('电池', '赵蕾开')."""
    text = raw_a.strip()
    if not text:
        return "", ""
    m = _DOMAIN_OWNER_RE.match(text)
    if m:
        return m.group(1).strip(), m.group(2).strip()
    return text, ""


def parse_links_cell(raw_e: str, xml_hyperlink: str = "") -> list[dict[str, Any]]:
    """
    Parse column E text line-by-line for one or more URLs with optional labels.
    XML hyperlink target is used only for cross-verification or fallback if text lacks URL.
    """
    links: list[dict[str, Any]] = []
    seen_urls: set[str] = set()
    lines = [ln.strip() for ln in (raw_e or "").splitlines() if ln.strip()]

    for line in lines:
        matches = list(_URL_RE.finditer(line))
        if not matches:
            continue
        for idx, m in enumerate(matches):
            url = m.group(0).rstrip(".,;。；")
            if url in seen_urls:
                continue
            seen_urls.add(url)
            prefix = line[: m.start()].strip() if idx == 0 else ""
            label = prefix.rstrip(":： ").strip()
            links.append(
                {
                    "label": label,
                    "url": url,
                    "is_primary": len(links) == 0,
                    "sort_order": len(links),
                    "hyperlink_verified": bool(xml_hyperlink and xml_hyperlink.strip() == url),
                }
            )

    if not links and xml_hyperlink and xml_hyperlink.strip().startswith(("http://", "https://")):
        links.append(
            {
                "label": "",
                "url": xml_hyperlink.strip(),
                "is_primary": True,
                "sort_order": 0,
                "hyperlink_verified": True,
            }
        )

    return links


def parse_size_field(raw: str) -> dict[str, Any]:
    """
    Parse heterogeneous PHM dataset size strings into structured min/max bytes,
    decimal/binary units, part breakdowns, confidence, and tier.
    """
    text = (raw or "").strip()
    if not text:
        return {
            "size_raw": "",
            "size_bytes_min": None,
            "size_bytes_max": None,
            "size_parts": [],
            "size_confidence": "unknown",
            "size_tier": "unknown",
        }

    parts: list[dict[str, Any]] = []
    for m in _SIZE_TOKEN_RE.finditer(text):
        label = (m.group(1) or "").strip()
        approx_marker = (m.group(2) or "").strip()
        num = float(m.group(3))
        unit = m.group(4).upper()
        byte_val = int(round(num * _UNIT_MULTIPLIERS[unit]))
        parts.append(
            {
                "label": label,
                "raw": m.group(0).strip(),
                "bytes": byte_val,
                "approx": bool(approx_marker),
            }
        )

    if not parts:
        return {
            "size_raw": text,
            "size_bytes_min": None,
            "size_bytes_max": None,
            "size_parts": [],
            "size_confidence": "unknown",
            "size_tier": "unknown",
        }

    split_labels = {"训练", "测试", "验证"}
    has_split_parts = any(p["label"] in split_labels for p in parts)
    if has_split_parts:
        total = sum(p["bytes"] for p in parts)
        b_min = total
        b_max = total
    else:
        vals = [p["bytes"] for p in parts]
        b_min = min(vals)
        b_max = max(vals)

    is_approx = (
        "约" in text
        or "大约" in text
        or "左右" in text
        or "~" in text
        or "需" in text
        or "确认" in text
        or any(p["approx"] for p in parts)
    )
    confidence = "approx" if is_approx else "exact"

    if b_max < 50 * 1000**2:
        tier = "light"
    elif b_max < 1000**3:
        tier = "medium"
    elif b_max < 10 * 1000**3:
        tier = "large"
    else:
        tier = "xlarge"

    return {
        "size_raw": text,
        "size_bytes_min": b_min,
        "size_bytes_max": b_max,
        "size_parts": [{"label": p["label"], "raw": p["raw"], "bytes": p["bytes"]} for p in parts],
        "size_confidence": confidence,
        "size_tier": tier,
    }


def _read_shared_strings(zf: zipfile.ZipFile) -> list[str]:
    if "xl/sharedStrings.xml" not in zf.namelist():
        return []
    root = ET.fromstring(zf.read("xl/sharedStrings.xml"))
    strings: list[str] = []
    for si in root.findall("m:si", _NS):
        texts = [t.text or "" for t in si.findall(".//m:t", _NS)]
        strings.append("".join(texts))
    return strings


def _resolve_sheets(zf: zipfile.ZipFile) -> list[tuple[str, str]]:
    wb = ET.fromstring(zf.read("xl/workbook.xml"))
    wb_rels = ET.fromstring(zf.read("xl/_rels/workbook.xml.rels"))
    rel_map = {rel.attrib["Id"]: rel.attrib["Target"] for rel in wb_rels}
    sheets: list[tuple[str, str]] = []
    for sheet in wb.findall(".//m:sheet", _NS):
        name = sheet.attrib.get("name", "Sheet")
        rid = sheet.attrib.get(f"{{{_REL_NS}}}id", "")
        target = rel_map.get(rid, "").lstrip("/")
        if not target.startswith("xl/"):
            target = "xl/" + target
        target = target.replace("xl/xl/", "xl/")
        sheets.append((name, target))
    return sheets


def parse_xlsx_xml(path: Path) -> dict[str, Any]:
    """
    Parse PHM dataset workbook directly from XML inside the .xlsx zip container.
    Avoids openpyxl style-table failures on Tencent Office / WPS files.
    """
    records: list[dict[str, Any]] = []
    notes: list[dict[str, Any]] = []

    with zipfile.ZipFile(path, "r") as zf:
        sst = _read_shared_strings(zf)
        for sheet_name, target in _resolve_sheets(zf):
            if target not in zf.namelist():
                continue

            rels_path = target.replace("worksheets/", "worksheets/_rels/") + ".rels"
            h_rels: dict[str, str] = {}
            if rels_path in zf.namelist():
                sr = ET.fromstring(zf.read(rels_path))
                for rel in sr:
                    h_rels[rel.attrib["Id"]] = rel.attrib.get("Target", "")

            sroot = ET.fromstring(zf.read(target))
            hlinks: dict[str, str] = {}
            for hl in sroot.findall(".//m:hyperlink", _NS):
                ref = hl.attrib.get("ref")
                hrid = hl.attrib.get(f"{{{_REL_NS}}}id")
                if ref and hrid in h_rels:
                    hlinks[ref] = h_rels[hrid]

            rows_el = sroot.findall(".//m:sheetData/m:row", _NS)
            if not rows_el:
                continue

            header_map: dict[str, str] = {}
            current_domain = ""
            current_domain_owner = ""

            for row_el in rows_el:
                row_num = int(row_el.attrib.get("r", "0") or "0")
                cells: dict[str, str] = {}
                row_hlinks: dict[str, str] = {}

                for c in row_el.findall("m:c", _NS):
                    ref = c.attrib.get("r", "")
                    col = _col_from_ref(ref)
                    t = c.attrib.get("t", "")
                    v_el = c.find("m:v", _NS)
                    is_el = c.find("m:is", _NS)
                    val = ""
                    if t == "s" and v_el is not None and v_el.text is not None:
                        val = sst[int(v_el.text)]
                    elif t == "inlineStr" and is_el is not None:
                        val = "".join(x.text or "" for x in is_el.findall(".//m:t", _NS))
                    elif v_el is not None and v_el.text is not None:
                        val = v_el.text
                    cells[col] = val.strip()
                    if ref in hlinks:
                        row_hlinks[col] = hlinks[ref]

                if not any(cells.values()):
                    continue

                # Header row detection
                if row_num == 1 or (cells.get("C") == "数据集名称" and cells.get("A") == "数据集领域"):
                    header_map = cells
                    continue

                col_a = cells.get("A", "")
                col_b = cells.get("B", "")
                col_c = cells.get("C", "")
                col_d = cells.get("D", "")
                col_e = cells.get("E", "")
                col_f = cells.get("F", "")
                col_g = cells.get("G", "")
                col_h = cells.get("H", "")

                has_url = bool(_URL_RE.search(col_e) or row_hlinks.get("E", "").startswith(("http://", "https://")))

                # Non-data / footer note rule: B and C empty, and E has no URL
                if not col_b and not col_c and not has_url:
                    note_parts = [v for k, v in sorted(cells.items()) if v]
                    if note_parts:
                        notes.append(
                            {
                                "source_file": path.name,
                                "sheet_name": sheet_name,
                                "row_num": row_num,
                                "note_text": " | ".join(note_parts),
                            }
                        )
                    continue

                # Valid data row: forward-fill domain from last non-empty A cell
                if col_a:
                    parsed_dom, parsed_owner = parse_domain_cell(col_a)
                    if parsed_dom:
                        current_domain = parsed_dom
                        current_domain_owner = parsed_owner

                domain = current_domain or "未分类"
                seq_val: int | None = None
                if col_b:
                    try:
                        seq_val = int(float(col_b))
                    except ValueError:
                        seq_val = None

                links = parse_links_cell(col_e, xml_hyperlink=row_hlinks.get("E", ""))
                size_info = parse_size_field(col_f)
                g_semantics = "工况备注" if domain == "轴承" else "用途说明"

                records.append(
                    {
                        "row_num": row_num,
                        "domain": domain,
                        "domain_owner": current_domain_owner,
                        "source_seq": seq_val,
                        "name": col_c,
                        "summary": col_d,
                        "purpose_or_notes": col_g,
                        "g_semantics": g_semantics,
                        "custodian": col_h or current_domain_owner,
                        "links": links,
                        "primary_url": links[0]["url"] if links else "",
                        **size_info,
                        "_header_detected": bool(header_map),
                    }
                )

    return {"records": records, "notes": notes}


def parse_csv_table(content: bytes, source_name: str = "upload.csv") -> dict[str, Any]:
    """Parse UTF-8/GBK CSV table with the same PHM dataset column conventions."""
    text = ""
    for enc in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            text = content.decode(enc)
            break
        except UnicodeDecodeError:
            continue
    if not text:
        text = content.decode("utf-8", errors="replace")

    reader = csv.DictReader(io.StringIO(text))
    records: list[dict[str, Any]] = []
    notes: list[dict[str, Any]] = []
    current_domain = ""
    current_domain_owner = ""

    for idx, row in enumerate(reader, start=2):
        col_a = (row.get("数据集领域") or row.get("domain") or "").strip()
        col_b = (row.get("序号") or row.get("seq") or "").strip()
        col_c = (row.get("数据集名称") or row.get("name") or "").strip()
        col_d = (row.get("数据集简介") or row.get("summary") or "").strip()
        col_e = (row.get("数据集链接") or row.get("url") or "").strip()
        col_f = (row.get("大小") or row.get("size") or "").strip()
        col_g = (row.get("数据集用途") or row.get("purpose") or "").strip()
        col_h = (row.get("负责人") or row.get("custodian") or "").strip()

        has_url = bool(_URL_RE.search(col_e))
        if not col_b and not col_c and not has_url:
            if any([col_a, col_d, col_f, col_g, col_h]):
                notes.append(
                    {
                        "source_file": source_name,
                        "sheet_name": "CSV",
                        "row_num": idx,
                        "note_text": " | ".join(x for x in [col_a, col_d, col_g] if x),
                    }
                )
            continue

        if col_a:
            parsed_dom, parsed_owner = parse_domain_cell(col_a)
            if parsed_dom:
                current_domain = parsed_dom
                current_domain_owner = parsed_owner

        domain = current_domain or "未分类"
        seq_val = int(float(col_b)) if col_b and col_b.replace(".", "", 1).isdigit() else None
        links = parse_links_cell(col_e)
        size_info = parse_size_field(col_f)
        g_semantics = "工况备注" if domain == "轴承" else "用途说明"

        records.append(
            {
                "row_num": idx,
                "domain": domain,
                "domain_owner": current_domain_owner,
                "source_seq": seq_val,
                "name": col_c,
                "summary": col_d,
                "purpose_or_notes": col_g,
                "g_semantics": g_semantics,
                "custodian": col_h or current_domain_owner,
                "links": links,
                "primary_url": links[0]["url"] if links else "",
                **size_info,
            }
        )

    return {"records": records, "notes": notes}


def import_parsed_to_db(conn: Any, parsed: dict[str, Any]) -> dict[str, int]:
    """Analyze parsed table rows with local PHM rules and idempotently upsert into SQLite."""
    from app.db import save_import_note, upsert_dataset
    from app.services.analyzer import analyze_with_rules

    imported = 0
    for rec in parsed["records"]:
        analysis = analyze_with_rules(rec)
        payload = {**rec, **analysis}
        upsert_dataset(conn, payload)
        imported += 1

    notes_saved = 0
    for note in parsed["notes"]:
        save_import_note(
            conn,
            source_file=note["source_file"],
            sheet_name=note["sheet_name"],
            row_num=note["row_num"],
            note_text=note["note_text"],
        )
        notes_saved += 1

    return {"imported": imported, "notes_saved": notes_saved}

