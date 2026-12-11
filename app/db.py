"""SQLite database layer with WAL mode, FTS5 search (CJK bigrams + LIKE fallback), and CRUD."""

from __future__ import annotations

import hashlib
import json
import re
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from app.config import DB_PATH
from app.taxonomy import (
    DOMAIN_RTF_LABELS,
    DOMAIN_SIGNAL_MAP,
    DOMAIN_TASK_MAP,
    TASK_ALLOWED_RTF,
    build_cjk_bigrams,
    expand_query_synonyms,
)

_FORBIDDEN_SETTING_KEY_FRAGMENTS = ("api_key", "secret", "password", "token")


def _utc_now() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def make_slug(domain: str, name: str, source_seq: int | None = None) -> str:
    """Create a deterministic, filesystem-safe slug for a dataset."""
    base = re.sub(r"[^a-z0-9]+", "-", f"{domain}-{name}".lower()).strip("-")
    digest = hashlib.sha1(f"{domain}::{name}".encode("utf-8")).hexdigest()[:8]
    prefix = "bat" if "电池" in domain else "eng" if "发动" in domain else "brg" if "轴" in domain else "phm"
    seq_part = f"{source_seq:02d}-" if source_seq is not None else ""
    ascii_part = base[:36].strip("-")
    if ascii_part:
        return f"{prefix}-{seq_part}{ascii_part}-{digest}"
    return f"{prefix}-{seq_part}{digest}"


def get_connection(db_path: Path | None = None) -> sqlite3.Connection:
    target = db_path or DB_PATH
    target.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(target), check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode = WAL")
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def db_session(db_path: Path | None = None) -> Iterator[sqlite3.Connection]:
    conn = get_connection(db_path)
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(db_path: Path | None = None) -> None:
    """Initialize SQLite schema and FTS5 index."""
    with db_session(db_path) as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS datasets (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                slug TEXT NOT NULL UNIQUE,
                domain TEXT NOT NULL,
                domain_owner TEXT NOT NULL DEFAULT '',
                source_seq INTEGER,
                name TEXT NOT NULL,
                aliases_json TEXT NOT NULL DEFAULT '[]',
                summary TEXT NOT NULL DEFAULT '',
                purpose_or_notes TEXT NOT NULL DEFAULT '',
                g_semantics TEXT NOT NULL DEFAULT '用途说明',
                custodian TEXT NOT NULL DEFAULT '',
                source_platform TEXT NOT NULL DEFAULT '',
                primary_url TEXT NOT NULL DEFAULT '',
                size_raw TEXT NOT NULL DEFAULT '',
                size_bytes_min INTEGER,
                size_bytes_max INTEGER,
                size_parts_json TEXT NOT NULL DEFAULT '[]',
                size_confidence TEXT NOT NULL DEFAULT 'unknown',
                size_tier TEXT NOT NULL DEFAULT 'unknown',
                sub_object TEXT NOT NULL DEFAULT '',
                tasks_json TEXT NOT NULL DEFAULT '[]',
                signals_json TEXT NOT NULL DEFAULT '[]',
                operating_conditions TEXT NOT NULL DEFAULT '',
                run_to_failure TEXT NOT NULL DEFAULT 'unknown',
                data_format TEXT NOT NULL DEFAULT '',
                sample_scale TEXT NOT NULL DEFAULT '',
                failure_definition TEXT NOT NULL DEFAULT '',
                analysis_highlights TEXT NOT NULL DEFAULT '',
                pitfalls TEXT NOT NULL DEFAULT '',
                analysis_source TEXT NOT NULL DEFAULT 'rule',
                bibtex TEXT NOT NULL DEFAULT '',
                keywords_zh_json TEXT NOT NULL DEFAULT '[]',
                keywords_en_json TEXT NOT NULL DEFAULT '[]',
                tags_json TEXT NOT NULL DEFAULT '[]',
                verification_status TEXT NOT NULL DEFAULT 'metadata_only',
                verification_error TEXT NOT NULL DEFAULT '',
                local_sample_path TEXT NOT NULL DEFAULT '',
                profile_json TEXT NOT NULL DEFAULT '{}',
                preview_image_path TEXT NOT NULL DEFAULT '',
                search_bigrams TEXT NOT NULL DEFAULT '',
                created_by TEXT,
                updated_by TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE UNIQUE INDEX IF NOT EXISTS uq_datasets_domain_seq
                ON datasets(domain, source_seq)
                WHERE source_seq IS NOT NULL;

            CREATE TABLE IF NOT EXISTS dataset_links (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                dataset_id INTEGER NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
                label TEXT NOT NULL DEFAULT '',
                url TEXT NOT NULL,
                is_primary INTEGER NOT NULL DEFAULT 0,
                sort_order INTEGER NOT NULL DEFAULT 0,
                hyperlink_verified INTEGER NOT NULL DEFAULT 0
            );

            CREATE INDEX IF NOT EXISTS idx_dataset_links_dataset_id
                ON dataset_links(dataset_id);

            CREATE TABLE IF NOT EXISTS import_notes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                source_file TEXT NOT NULL,
                sheet_name TEXT NOT NULL,
                row_num INTEGER NOT NULL,
                note_text TEXT NOT NULL,
                created_at TEXT NOT NULL,
                UNIQUE(source_file, sheet_name, row_num)
            );

            CREATE TABLE IF NOT EXISTS app_settings (
                key TEXT PRIMARY KEY,
                value_json TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE VIRTUAL TABLE IF NOT EXISTS datasets_fts USING fts5(
                dataset_id UNINDEXED,
                name,
                aliases,
                domain,
                summary,
                purpose_or_notes,
                keywords,
                search_bigrams,
                tokenize='unicode61'
            );
            """
        )


def _compute_search_fields(data: dict[str, Any]) -> tuple[str, str]:
    aliases = data.get("aliases") or []
    kw_zh = data.get("keywords_zh") or []
    kw_en = data.get("keywords_en") or []
    tasks = data.get("tasks") or []
    signals = data.get("signals") or []
    tags = data.get("tags") or []
    keywords_joined = " ".join([*kw_zh, *kw_en, *tasks, *signals, *tags])
    combined = " ".join(
        [
            data.get("name", ""),
            " ".join(aliases),
            data.get("domain", ""),
            data.get("sub_object", ""),
            data.get("summary", ""),
            data.get("purpose_or_notes", ""),
            data.get("operating_conditions", ""),
            data.get("analysis_highlights", ""),
            data.get("pitfalls", ""),
            data.get("custodian", ""),
            data.get("source_platform", ""),
            keywords_joined,
        ]
    )
    return keywords_joined, build_cjk_bigrams(combined)


def _sync_fts(conn: sqlite3.Connection, dataset_id: int, data: dict[str, Any], keywords_joined: str, bigrams: str) -> None:
    conn.execute("DELETE FROM datasets_fts WHERE dataset_id = ?", (dataset_id,))
    conn.execute(
        """
        INSERT INTO datasets_fts (
            dataset_id, name, aliases, domain, summary, purpose_or_notes, keywords, search_bigrams
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            dataset_id,
            data.get("name", ""),
            " ".join(data.get("aliases") or []),
            data.get("domain", ""),
            data.get("summary", ""),
            data.get("purpose_or_notes", ""),
            keywords_joined,
            bigrams,
        ),
    )


def _row_to_dict(conn: sqlite3.Connection, row: sqlite3.Row) -> dict[str, Any]:
    d = dict(row)
    json_list_fields = (
        ("aliases_json", "aliases"),
        ("size_parts_json", "size_parts"),
        ("tasks_json", "tasks"),
        ("signals_json", "signals"),
        ("keywords_zh_json", "keywords_zh"),
        ("keywords_en_json", "keywords_en"),
        ("tags_json", "tags"),
    )
    for src, dst in json_list_fields:
        try:
            d[dst] = json.loads(d.pop(src) or "[]")
        except json.JSONDecodeError:
            d[dst] = []
    try:
        d["profile"] = json.loads(d.pop("profile_json") or "{}")
    except json.JSONDecodeError:
        d["profile"] = {}

    links = conn.execute(
        """
        SELECT id, label, url, is_primary, sort_order, hyperlink_verified
        FROM dataset_links
        WHERE dataset_id = ?
        ORDER BY sort_order ASC, id ASC
        """,
        (d["id"],),
    ).fetchall()
    d["links"] = [
        {
            "id": l["id"],
            "label": l["label"],
            "url": l["url"],
            "is_primary": bool(l["is_primary"]),
            "sort_order": l["sort_order"],
            "hyperlink_verified": bool(l["hyperlink_verified"]),
        }
        for l in links
    ]
    d.pop("search_bigrams", None)
    return d


def upsert_dataset(conn: sqlite3.Connection, payload: dict[str, Any]) -> int:
    """Insert or idempotently update a dataset record by (domain, source_seq) or slug."""
    now = _utc_now()
    domain = payload["domain"].strip()
    name = payload["name"].strip()
    source_seq = payload.get("source_seq")
    slug = payload.get("slug") or make_slug(domain, name, source_seq)

    existing_row = None
    if source_seq is not None:
        existing_row = conn.execute(
            "SELECT id, slug FROM datasets WHERE domain = ? AND source_seq = ?",
            (domain, source_seq),
        ).fetchone()
    if existing_row is None:
        existing_row = conn.execute(
            "SELECT id, slug FROM datasets WHERE slug = ?",
            (slug,),
        ).fetchone()

    links = payload.get("links") or []
    primary_url = payload.get("primary_url") or (links[0]["url"] if links else "")
    keywords_joined, bigrams = _compute_search_fields(payload)

    columns = {
        "slug": existing_row["slug"] if existing_row else slug,
        "domain": domain,
        "domain_owner": payload.get("domain_owner", ""),
        "source_seq": source_seq,
        "name": name,
        "aliases_json": json.dumps(payload.get("aliases") or [], ensure_ascii=False),
        "summary": payload.get("summary", ""),
        "purpose_or_notes": payload.get("purpose_or_notes", ""),
        "g_semantics": payload.get("g_semantics", "用途说明"),
        "custodian": payload.get("custodian", ""),
        "source_platform": payload.get("source_platform", ""),
        "primary_url": primary_url,
        "size_raw": payload.get("size_raw", ""),
        "size_bytes_min": payload.get("size_bytes_min"),
        "size_bytes_max": payload.get("size_bytes_max"),
        "size_parts_json": json.dumps(payload.get("size_parts") or [], ensure_ascii=False),
        "size_confidence": payload.get("size_confidence", "unknown"),
        "size_tier": payload.get("size_tier", "unknown"),
        "sub_object": payload.get("sub_object", ""),
        "tasks_json": json.dumps(payload.get("tasks") or [], ensure_ascii=False),
        "signals_json": json.dumps(payload.get("signals") or [], ensure_ascii=False),
        "operating_conditions": payload.get("operating_conditions", ""),
        "run_to_failure": payload.get("run_to_failure", "unknown"),
        "data_format": payload.get("data_format", ""),
        "sample_scale": payload.get("sample_scale", ""),
        "failure_definition": payload.get("failure_definition", ""),
        "analysis_highlights": payload.get("analysis_highlights", ""),
        "pitfalls": payload.get("pitfalls", ""),
        "analysis_source": payload.get("analysis_source", "rule"),
        "bibtex": payload.get("bibtex", ""),
        "keywords_zh_json": json.dumps(payload.get("keywords_zh") or [], ensure_ascii=False),
        "keywords_en_json": json.dumps(payload.get("keywords_en") or [], ensure_ascii=False),
        "tags_json": json.dumps(payload.get("tags") or [], ensure_ascii=False),
        "search_bigrams": bigrams,
        "updated_by": payload.get("updated_by"),
        "updated_at": now,
    }

    if existing_row is None:
        columns["verification_status"] = payload.get("verification_status", "metadata_only")
        columns["verification_error"] = payload.get("verification_error", "")
        columns["local_sample_path"] = payload.get("local_sample_path", "")
        columns["profile_json"] = json.dumps(payload.get("profile") or {}, ensure_ascii=False)
        columns["preview_image_path"] = payload.get("preview_image_path", "")
        columns["created_by"] = payload.get("created_by")
        columns["created_at"] = now

        keys = list(columns.keys())
        placeholders = ", ".join(["?"] * len(keys))
        cur = conn.execute(
            f"INSERT INTO datasets ({', '.join(keys)}) VALUES ({placeholders})",
            [columns[k] for k in keys],
        )
        dataset_id = int(cur.lastrowid)
    else:
        dataset_id = int(existing_row["id"])
        # Preserve verification fields unless explicitly passed
        for opt_key in ("verification_status", "verification_error", "local_sample_path", "preview_image_path"):
            if opt_key in payload and payload[opt_key] is not None:
                columns[opt_key] = payload[opt_key]
        if "profile" in payload and payload["profile"] is not None:
            columns["profile_json"] = json.dumps(payload["profile"], ensure_ascii=False)

        assignments = ", ".join(f"{k} = ?" for k in columns.keys())
        conn.execute(
            f"UPDATE datasets SET {assignments} WHERE id = ?",
            [*columns.values(), dataset_id],
        )

    if "links" in payload:
        conn.execute("DELETE FROM dataset_links WHERE dataset_id = ?", (dataset_id,))
        for idx, link in enumerate(links):
            conn.execute(
                """
                INSERT INTO dataset_links (dataset_id, label, url, is_primary, sort_order, hyperlink_verified)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    dataset_id,
                    link.get("label", ""),
                    link["url"],
                    1 if (link.get("is_primary") or idx == 0) else 0,
                    link.get("sort_order", idx),
                    1 if link.get("hyperlink_verified") else 0,
                ),
            )

    _sync_fts(conn, dataset_id, payload, keywords_joined, bigrams)
    return dataset_id


def update_dataset_fields(conn: sqlite3.Connection, dataset_id: int, updates: dict[str, Any]) -> dict[str, Any] | None:
    """Partially update an existing dataset and re-sync FTS5."""
    current = get_dataset_by_id(conn, dataset_id)
    if current is None:
        return None
    merged = {**current, **updates}
    merged["updated_at"] = _utc_now()
    upsert_payload = {**merged}
    # Ensure slug & seq stay intact unless domain/name explicitly conflict
    upsert_payload["slug"] = current["slug"]
    upsert_payload["source_seq"] = current["source_seq"]

    # Direct column update by ID to allow domain/name edits cleanly
    links = updates.get("links")
    keywords_joined, bigrams = _compute_search_fields(merged)
    cols = {
        "domain": merged["domain"],
        "domain_owner": merged.get("domain_owner", ""),
        "name": merged["name"],
        "aliases_json": json.dumps(merged.get("aliases") or [], ensure_ascii=False),
        "summary": merged.get("summary", ""),
        "purpose_or_notes": merged.get("purpose_or_notes", ""),
        "g_semantics": merged.get("g_semantics", "用途说明"),
        "custodian": merged.get("custodian", ""),
        "source_platform": merged.get("source_platform", ""),
        "primary_url": (links[0]["url"] if links else merged.get("primary_url", "")),
        "size_raw": merged.get("size_raw", ""),
        "size_bytes_min": merged.get("size_bytes_min"),
        "size_bytes_max": merged.get("size_bytes_max"),
        "size_parts_json": json.dumps(merged.get("size_parts") or [], ensure_ascii=False),
        "size_confidence": merged.get("size_confidence", "unknown"),
        "size_tier": merged.get("size_tier", "unknown"),
        "sub_object": merged.get("sub_object", ""),
        "tasks_json": json.dumps(merged.get("tasks") or [], ensure_ascii=False),
        "signals_json": json.dumps(merged.get("signals") or [], ensure_ascii=False),
        "operating_conditions": merged.get("operating_conditions", ""),
        "run_to_failure": merged.get("run_to_failure", "unknown"),
        "data_format": merged.get("data_format", ""),
        "sample_scale": merged.get("sample_scale", ""),
        "failure_definition": merged.get("failure_definition", ""),
        "analysis_highlights": merged.get("analysis_highlights", ""),
        "pitfalls": merged.get("pitfalls", ""),
        "analysis_source": merged.get("analysis_source", "rule"),
        "bibtex": merged.get("bibtex", ""),
        "keywords_zh_json": json.dumps(merged.get("keywords_zh") or [], ensure_ascii=False),
        "keywords_en_json": json.dumps(merged.get("keywords_en") or [], ensure_ascii=False),
        "tags_json": json.dumps(merged.get("tags") or [], ensure_ascii=False),
        "verification_status": merged.get("verification_status", "metadata_only"),
        "verification_error": merged.get("verification_error", ""),
        "local_sample_path": merged.get("local_sample_path", ""),
        "profile_json": json.dumps(merged.get("profile") or {}, ensure_ascii=False),
        "preview_image_path": merged.get("preview_image_path", ""),
        "search_bigrams": bigrams,
        "updated_by": merged.get("updated_by"),
        "updated_at": _utc_now(),
    }
    assignments = ", ".join(f"{k} = ?" for k in cols.keys())
    conn.execute(f"UPDATE datasets SET {assignments} WHERE id = ?", [*cols.values(), dataset_id])

    if links is not None:
        conn.execute("DELETE FROM dataset_links WHERE dataset_id = ?", (dataset_id,))
        for idx, link in enumerate(links):
            conn.execute(
                """
                INSERT INTO dataset_links (dataset_id, label, url, is_primary, sort_order, hyperlink_verified)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (
                    dataset_id,
                    link.get("label", ""),
                    link["url"],
                    1 if (link.get("is_primary") or idx == 0) else 0,
                    link.get("sort_order", idx),
                    1 if link.get("hyperlink_verified") else 0,
                ),
            )

    _sync_fts(conn, dataset_id, merged, keywords_joined, bigrams)
    return get_dataset_by_id(conn, dataset_id)


def get_dataset_by_id(conn: sqlite3.Connection, dataset_id: int) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM datasets WHERE id = ?", (dataset_id,)).fetchone()
    if row is None:
        return None
    return _row_to_dict(conn, row)


def get_dataset_by_slug(conn: sqlite3.Connection, slug: str) -> dict[str, Any] | None:
    row = conn.execute("SELECT * FROM datasets WHERE slug = ?", (slug,)).fetchone()
    if row is None:
        return None
    return _row_to_dict(conn, row)


def delete_dataset(conn: sqlite3.Connection, dataset_id: int) -> bool:
    conn.execute("DELETE FROM datasets_fts WHERE dataset_id = ?", (dataset_id,))
    cur = conn.execute("DELETE FROM datasets WHERE id = ?", (dataset_id,))
    return cur.rowcount > 0


def save_import_note(
    conn: sqlite3.Connection, source_file: str, sheet_name: str, row_num: int, note_text: str
) -> None:
    conn.execute(
        """
        INSERT INTO import_notes (source_file, sheet_name, row_num, note_text, created_at)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(source_file, sheet_name, row_num) DO UPDATE SET
            note_text = excluded.note_text
        """,
        (source_file, sheet_name, row_num, note_text, _utc_now()),
    )


def list_import_notes(conn: sqlite3.Connection) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT id, source_file, sheet_name, row_num, note_text, created_at FROM import_notes ORDER BY id ASC"
    ).fetchall()
    return [dict(r) for r in rows]


def get_setting(conn: sqlite3.Connection, key: str, default: Any = None) -> Any:
    row = conn.execute("SELECT value_json FROM app_settings WHERE key = ?", (key,)).fetchone()
    if row is None:
        return default
    try:
        return json.loads(row["value_json"])
    except json.JSONDecodeError:
        return default


def set_setting(conn: sqlite3.Connection, key: str, value: Any) -> None:
    lower_key = key.lower()
    if any(frag in lower_key for frag in _FORBIDDEN_SETTING_KEY_FRAGMENTS):
        raise ValueError(f"Refusing to persist secret setting '{key}' into SQLite.")
    serialized = json.dumps(value, ensure_ascii=False)
    conn.execute(
        """
        INSERT INTO app_settings (key, value_json, updated_at)
        VALUES (?, ?, ?)
        ON CONFLICT(key) DO UPDATE SET
            value_json = excluded.value_json,
            updated_at = excluded.updated_at
        """,
        (key, serialized, _utc_now()),
    )


def get_custom_synonym_groups(conn: sqlite3.Connection) -> list[list[str]]:
    val = get_setting(conn, "custom_synonyms", [])
    if isinstance(val, list):
        return [grp for grp in val if isinstance(grp, list) and grp]
    return []


def _escape_fts_token(token: str) -> str:
    cleaned = token.replace('"', '""').strip()
    return f'"{cleaned}"'


def _term_matches_text(term: str, text: str) -> bool:
    """Match a search term against text with boundary protection for short ASCII acronyms."""
    if not term or not text:
        return False
    t = term.strip()
    if not t:
        return False
    if t.isascii() and len(t) <= 3:
        pattern = rf"(?<![A-Za-z0-9]){re.escape(t)}(?![A-Za-z0-9])"
        return re.search(pattern, text, re.IGNORECASE) is not None
    low_t = t.lower()
    low_text = text.lower()
    if low_t in low_text:
        return True
    # Allow 'cmapss' <-> 'c-mapss' for ASCII terms >= 4 chars
    if t.isascii() and len(t) >= 4:
        norm_t = re.sub(r"[-_]+", "", low_t)
        norm_text = re.sub(r"[-_]+", "", low_text)
        if len(norm_t) >= 4 and norm_t in norm_text:
            return True
    return False


def _score_item_against_clauses(
    item: dict[str, Any],
    clause_specs: list[tuple[str, list[str]]],
    exact_match: bool,
) -> tuple[float, list[dict[str, Any]]] | None:
    """
    Evaluate an item against whitespace-separated query clauses.
    Every clause must match (AND); within a clause, raw term or synonyms match (OR).
    Synonyms only match structured Tier 1 & Tier 2 fields to avoid prose false positives.
    """
    field_specs: list[tuple[str, str, int, int]] = [
        ("名称", item.get("name") or "", 42, 30),
        ("别名", " ".join(item.get("aliases") or []), 38, 26),
        ("领域", item.get("domain") or "", 36, 26),
        ("中文关键词", " ".join(item.get("keywords_zh") or []), 26, 18),
        ("英文关键词", " ".join(item.get("keywords_en") or []), 26, 18),
        ("PHM任务", " ".join(item.get("tasks") or []), 24, 16),
        ("物理信号", " ".join(item.get("signals") or []), 24, 16),
        ("细分对象", item.get("sub_object") or "", 22, 15),
        ("标签", " ".join(item.get("tags") or []), 20, 14),
        ("简介", item.get("summary") or "", 12, 0),
        ("用途/工况", item.get("purpose_or_notes") or "", 8, 0),
        ("工况特征", item.get("operating_conditions") or "", 6, 0),
        ("负责人", item.get("custodian") or "", 6, 0),
        ("托管平台", item.get("source_platform") or "", 6, 0),
        ("避坑说明", item.get("pitfalls") or "", 4, 0),
    ]

    total_score = 0.0
    reasons: list[tuple[int, dict[str, Any]]] = []

    for raw_term, syn_terms in clause_specs:
        clause_hit = False
        clause_best_score = 0.0
        candidates: list[tuple[str, bool]] = [(raw_term, False)]
        if not exact_match:
            raw_low = raw_term.lower()
            for syn in syn_terms:
                if syn.lower() != raw_low:
                    candidates.append((syn, True))

        for field_label, text_val, raw_w, syn_w in field_specs:
            if not text_val:
                continue
            for cand, via_syn in candidates:
                w = syn_w if via_syn else raw_w
                if w <= 0:
                    continue
                if _term_matches_text(cand, text_val):
                    clause_hit = True
                    if w > clause_best_score:
                        clause_best_score = float(w)
                    total_score += float(w)
                    reasons.append(
                        (
                            w,
                            {
                                "field": field_label,
                                "term": cand,
                                "via_synonym": via_syn,
                            },
                        )
                    )
                    break  # count each field once per clause at highest matching weight

        if not clause_hit:
            return None
        total_score += clause_best_score

    reasons.sort(key=lambda pair: (-pair[0], pair[1]["via_synonym"]))
    dedup_reasons: list[dict[str, Any]] = []
    seen_rf: set[tuple[str, str]] = set()
    for _, r in reasons:
        key = (r["field"], r["term"].lower())
        if key in seen_rf:
            continue
        seen_rf.add(key)
        dedup_reasons.append(r)
        if len(dedup_reasons) >= 3:
            break

    return total_score, dedup_reasons


def search_datasets(
    conn: sqlite3.Connection,
    q: str = "",
    exact_match: bool = False,
    domain: str = "",
    task: str = "",
    signal: str = "",
    run_to_failure: str = "",
    size_tier: str = "",
    verification_status: str = "",
    custodian: str = "",
    sort_by: str = "default",
) -> dict[str, Any]:
    """Search datasets via field-weighted precision scoring + synonym expansion, plus live facets."""
    custom_groups = get_custom_synonym_groups(conn)
    expanded_terms, synonym_hints = expand_query_synonyms(q, custom_groups=custom_groups)

    raw_clauses = [t.strip() for t in re.split(r"\s+", (q or "").strip()) if t.strip()]
    clause_specs: list[tuple[str, list[str]]] = []
    for cl in raw_clauses:
        cl_expanded, _ = expand_query_synonyms(cl, custom_groups=custom_groups)
        clause_specs.append((cl, cl_expanded))

    all_rows = conn.execute("SELECT * FROM datasets ORDER BY id ASC").fetchall()
    all_items = [_row_to_dict(conn, r) for r in all_rows]

    matched_scores: dict[int, float] | None = None
    if clause_specs:
        matched_scores = {}
        query_items: list[dict[str, Any]] = []
        for item in all_items:
            scored = _score_item_against_clauses(item, clause_specs, exact_match=exact_match)
            if scored is not None:
                score, reasons = scored
                matched_scores[item["id"]] = score
                item["match_reasons"] = reasons
                query_items.append(item)
    else:
        for item in all_items:
            item["match_reasons"] = []
        query_items = all_items

    def _parse_filter_set(val: str) -> set[str]:
        return {x.strip() for x in (val or "").split(",") if x.strip()}

    domain_set = _parse_filter_set(domain)
    task_set = _parse_filter_set(task)
    signal_set = _parse_filter_set(signal)
    rtf_set = _parse_filter_set(run_to_failure)
    size_set = _parse_filter_set(size_tier)
    vs_set = _parse_filter_set(verification_status)
    cust_set = _parse_filter_set(custodian)

    def _matches_filters(item: dict[str, Any], skip_key: str = "") -> bool:
        if skip_key != "domain" and domain_set and item["domain"] not in domain_set:
            return False
        if skip_key != "task" and task_set and not task_set.intersection(item["tasks"]):
            return False
        if skip_key != "signal" and signal_set and not signal_set.intersection(item["signals"]):
            return False
        if skip_key != "run_to_failure" and rtf_set and item["run_to_failure"] not in rtf_set:
            return False
        if skip_key != "size_tier" and size_set and item["size_tier"] not in size_set:
            return False
        if (
            skip_key != "verification_status"
            and vs_set
            and item["verification_status"] not in vs_set
        ):
            return False
        if skip_key != "custodian" and cust_set and item["custodian"] not in cust_set:
            return False
        return True

    filtered = [item for item in query_items if _matches_filters(item)]

    # Compute facet counts (pre-populate domain always; custodian filtered by selected domains if any)
    facets: dict[str, dict[str, int]] = {
        "domain": {},
        "custodian": {},
        "task": {},
        "signal": {},
        "run_to_failure": {},
        "size_tier": {},
        "verification_status": {},
    }
    custodian_domain_tally: dict[str, dict[str, int]] = {}
    for item in all_items:
        if item.get("domain"):
            facets["domain"].setdefault(item["domain"], 0)
        cu = item.get("custodian")
        if cu and item.get("domain"):
            custodian_domain_tally.setdefault(cu, {})
            custodian_domain_tally[cu][item["domain"]] = (
                custodian_domain_tally[cu].get(item["domain"], 0) + 1
            )

    custodian_domains = {
        cu: max(dom_map.items(), key=lambda kv: kv[1])[0]
        for cu, dom_map in custodian_domain_tally.items()
    }
    for cu, primary_dom in custodian_domains.items():
        if not domain_set or primary_dom in domain_set:
            facets["custodian"].setdefault(cu, 0)

    for item in query_items:
        if _matches_filters(item, "domain"):
            facets["domain"][item["domain"]] = facets["domain"].get(item["domain"], 0) + 1
        if _matches_filters(item, "task"):
            for t in item["tasks"]:
                facets["task"][t] = facets["task"].get(t, 0) + 1
        if _matches_filters(item, "signal"):
            for s in item["signals"]:
                facets["signal"][s] = facets["signal"].get(s, 0) + 1
        if _matches_filters(item, "run_to_failure"):
            rtf = item["run_to_failure"]
            facets["run_to_failure"][rtf] = facets["run_to_failure"].get(rtf, 0) + 1
        if _matches_filters(item, "size_tier"):
            st = item["size_tier"]
            facets["size_tier"][st] = facets["size_tier"].get(st, 0) + 1
        if _matches_filters(item, "verification_status"):
            vs = item["verification_status"]
            facets["verification_status"][vs] = facets["verification_status"].get(vs, 0) + 1
        if _matches_filters(item, "custodian") and item["custodian"]:
            cu = item["custodian"]
            if not domain_set or custodian_domains.get(cu) in domain_set or item["domain"] in domain_set:
                facets["custodian"][cu] = facets["custodian"].get(cu, 0) + 1

    # Sorting
    if sort_by == "size_asc":
        filtered.sort(key=lambda x: (x["size_bytes_max"] is None, x["size_bytes_max"] or 0, x["id"]))
    elif sort_by == "size_desc":
        filtered.sort(key=lambda x: (x["size_bytes_max"] is None, -(x["size_bytes_max"] or 0), x["id"]))
    elif sort_by == "name":
        filtered.sort(key=lambda x: x["name"].lower())
    elif sort_by == "updated":
        filtered.sort(key=lambda x: x["updated_at"], reverse=True)
    elif matched_scores is not None:
        filtered.sort(key=lambda x: (-matched_scores.get(x["id"], 0.0), x["id"]))
    else:
        filtered.sort(key=lambda x: (x["domain"], x["source_seq"] or 9999, x["id"]))

    return {
        "total": len(filtered),
        "total_in_db": len(all_items),
        "items": filtered,
        "facets": facets,
        "facet_meta": {
            "signal_by_domain": DOMAIN_SIGNAL_MAP,
            "task_by_domain": DOMAIN_TASK_MAP,
            "task_allowed_rtf": TASK_ALLOWED_RTF,
            "rtf_labels_by_domain": DOMAIN_RTF_LABELS,
            "custodian_domains": custodian_domains,
        },
        "synonym_hints": synonym_hints,
        "expanded_terms": expanded_terms,
    }
