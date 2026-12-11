"""Ingestion (URL, PDF/Markdown, Excel/CSV), re-analysis, and sample profiling API routes."""

from __future__ import annotations

import tempfile
from pathlib import Path

from fastapi import APIRouter, File, Form, HTTPException, UploadFile

from app.config import MAX_SINGLE_FILE_BYTES, PREVIEWS_DIR, SAMPLES_DIR
from app.db import db_session, get_dataset_by_id, update_dataset_fields, upsert_dataset
from app.models import AnalyzeRequest, ProfileRequest, UrlIngestRequest
from app.services.analyzer import analyze_with_llm, analyze_with_rules
from app.services.downloader import (
    _safe_filename,
    download_dataset_sample,
    download_fallback_from_readme,
)
from app.services.excel_importer import (
    import_parsed_to_db,
    parse_csv_table,
    parse_size_field,
    parse_xlsx_xml,
)
from app.services.profiler import profile_directory
from app.services.web_fetcher import _guess_domain_from_text, extract_document_text, fetch_url_metadata

router = APIRouter(prefix="/api", tags=["ingest"])


@router.post("/ingest/url")
def api_ingest_url(body: UrlIngestRequest):
    try:
        fetched = fetch_url_metadata(body.url)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"抓取 URL 失败: {exc}") from exc

    domain = body.domain.strip() or fetched.get("domain_guess") or "通用PHM"
    name = body.name.strip() or fetched.get("title") or body.url
    size_info = parse_size_field(fetched.get("size_raw", ""))

    base_record = {
        "domain": domain,
        "name": name,
        "summary": fetched.get("summary", ""),
        "purpose_or_notes": "",
        "g_semantics": "用途说明",
        "custodian": body.custodian.strip(),
        "primary_url": body.url,
        "links": [{"label": "来源链接", "url": body.url, "is_primary": True, "sort_order": 0}],
        **size_info,
    }

    if body.use_llm:
        analysis, message = analyze_with_llm(base_record, extra_text=fetched.get("extra_text", ""))
    else:
        analysis = analyze_with_rules(base_record, extra_text=fetched.get("extra_text", ""))
        message = "已使用本地 PHM 规则引擎完成分析。"

    payload = {**base_record, **analysis}
    if not body.save_to_db:
        return {"dataset": payload, "message": message}

    with db_session() as conn:
        did = upsert_dataset(conn, payload)
        saved = get_dataset_by_id(conn, did)
    return {"dataset": saved, "message": message}


@router.post("/ingest/pdf")
async def api_ingest_pdf(
    file: UploadFile = File(...),
    domain: str = Form(default=""),
    name: str = Form(default=""),
    url: str = Form(default=""),
    custodian: str = Form(default=""),
    use_llm: bool = Form(default=True),
):
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="上传文件为空")

    title_guess, text = extract_document_text(raw, file.filename or "document.pdf")
    resolved_domain = domain.strip() or _guess_domain_from_text(text)
    resolved_name = name.strip() or title_guess or (file.filename or "Uploaded Dataset")

    base_record = {
        "domain": resolved_domain,
        "name": resolved_name,
        "summary": text[:500].replace("\n", " "),
        "purpose_or_notes": f"来自文档 {file.filename} 自动抽取",
        "g_semantics": "用途说明",
        "custodian": custodian.strip(),
        "primary_url": url.strip(),
        "links": ([{"label": "附带链接", "url": url.strip(), "is_primary": True, "sort_order": 0}] if url.strip() else []),
        **parse_size_field(""),
    }
    if use_llm:
        analysis, message = analyze_with_llm(base_record, extra_text=text)
    else:
        analysis = analyze_with_rules(base_record, extra_text=text)
        message = "已使用本地 PHM 规则引擎分析上传文档。"

    payload = {**base_record, **analysis}
    with db_session() as conn:
        did = upsert_dataset(conn, payload)
        saved = get_dataset_by_id(conn, did)
    return {"dataset": saved, "message": message}


@router.post("/ingest/excel")
async def api_ingest_excel(file: UploadFile = File(...)):
    filename = file.filename or "upload.xlsx"
    raw = await file.read()
    if not raw:
        raise HTTPException(status_code=400, detail="上传表格为空")

    if filename.lower().endswith(".csv"):
        parsed = parse_csv_table(raw, source_name=filename)
    elif filename.lower().endswith(".xlsx"):
        with tempfile.NamedTemporaryFile(suffix=".xlsx", delete=False) as tmp:
            tmp.write(raw)
            tmp_path = Path(tmp.name)
        try:
            parsed = parse_xlsx_xml(tmp_path)
            for n in parsed["notes"]:
                n["source_file"] = filename
        finally:
            tmp_path.unlink(missing_ok=True)
    else:
        raise HTTPException(status_code=400, detail="仅支持 .xlsx 或 .csv 文件")

    with db_session() as conn:
        stats = import_parsed_to_db(conn, parsed)
    return stats


@router.post("/datasets/{dataset_id}/analyze")
def api_reanalyze_dataset(dataset_id: int, body: AnalyzeRequest):
    with db_session() as conn:
        ds = get_dataset_by_id(conn, dataset_id)
    if ds is None:
        raise HTTPException(status_code=404, detail="Dataset not found")

    if body.mode == "rule":
        analysis = analyze_with_rules(ds, profile=ds.get("profile"))
        msg = "已使用本地 PHM 规则引擎完成重分析。"
    else:
        analysis, msg = analyze_with_llm(ds, profile=ds.get("profile"))

    with db_session() as conn:
        updated = update_dataset_fields(conn, dataset_id, analysis)
    return {"dataset": updated, "message": msg}


@router.post("/datasets/{dataset_id}/profile")
def api_profile_dataset(dataset_id: int, body: ProfileRequest):
    with db_session() as conn:
        ds = get_dataset_by_id(conn, dataset_id)
    if ds is None:
        raise HTTPException(status_code=404, detail="Dataset not found")

    max_bytes = body.max_single_file_mb * 1024 * 1024
    dl = download_dataset_sample(
        ds,
        max_single_bytes=max_bytes,
        samples_root=SAMPLES_DIR,
        force=body.force_redownload,
    )
    if not dl["ok"]:
        with db_session() as conn:
            updated = update_dataset_fields(
                conn,
                dataset_id,
                {"verification_status": "failed", "verification_error": dl["error"]},
            )
        return {"ok": False, "dataset": updated, "message": dl["error"]}

    prof = profile_directory(
        sample_dir=Path(dl["sample_dir"]),
        slug=ds["slug"],
        dataset_name=ds["name"],
        domain=ds["domain"],
        previews_dir=PREVIEWS_DIR,
    )
    fallback_source = ""
    if not prof["ok"]:
        fb = download_fallback_from_readme(
            sample_dir=Path(dl["sample_dir"]),
            max_single_bytes=max_bytes,
            samples_root=SAMPLES_DIR,
        )
        if fb.get("ok"):
            fallback_source = str(fb.get("source_url") or "")
            prof = profile_directory(
                sample_dir=Path(dl["sample_dir"]),
                slug=ds["slug"],
                dataset_name=ds["name"],
                domain=ds["domain"],
                previews_dir=PREVIEWS_DIR,
            )
        elif fb.get("error"):
            prof = {**prof, "error": f"{prof['error']}（README 外部数据回退：{fb['error']}）"}

    if not prof["ok"]:
        with db_session() as conn:
            updated = update_dataset_fields(
                conn,
                dataset_id,
                {
                    "verification_status": "failed",
                    "verification_error": prof["error"],
                    "local_sample_path": dl["sample_dir"],
                    "profile": prof.get("profile") or {},
                },
            )
        return {"ok": False, "dataset": updated, "message": prof["error"]}

    enriched = analyze_with_rules(ds, profile=prof["profile"])
    with db_session() as conn:
        updated = update_dataset_fields(
            conn,
            dataset_id,
            {
                "verification_status": "profiled",
                "verification_error": "",
                "local_sample_path": dl["sample_dir"],
                "profile": prof["profile"],
                "preview_image_path": prof["preview_image_path"],
                "data_format": enriched["data_format"],
            },
        )
    msg = (
        f"已自动从 README 外部链接 ({fallback_source}) 下载样本并完成数据剖析与波形绘制！"
        if fallback_source
        else "样本下载、数据剖析与预览图生成成功！"
    )
    return {"ok": True, "dataset": updated, "message": msg}


_ALLOWED_SAMPLE_EXTS = {".zip", ".csv", ".txt", ".tsv", ".dat", ".mat", ".h5", ".hdf5", ".xlsx", ".pkl"}


@router.post("/datasets/{dataset_id}/profile/upload")
async def api_upload_profile_sample(dataset_id: int, file: UploadFile = File(...)):
    """Allow uploading a locally downloaded sample file directly for profiling & chart preview."""
    with db_session() as conn:
        ds = get_dataset_by_id(conn, dataset_id)
    if ds is None:
        raise HTTPException(status_code=404, detail="Dataset not found")

    orig_name = file.filename or "sample.bin"
    ext = Path(orig_name).suffix.lower()
    if ext not in _ALLOWED_SAMPLE_EXTS:
        raise HTTPException(
            status_code=400,
            detail=f"不支持的样本格式 {ext or '(无扩展名)'}，支持：{', '.join(sorted(_ALLOWED_SAMPLE_EXTS))}",
        )

    sample_dir = SAMPLES_DIR / ds["slug"]
    sample_dir.mkdir(parents=True, exist_ok=True)
    safe_name = _safe_filename(orig_name)
    if not safe_name.lower().endswith(ext):
        safe_name = f"{safe_name}{ext}"
    dest_path = sample_dir / safe_name

    written = 0
    tmp_path = sample_dir / f".{safe_name}.upload"
    try:
        with open(tmp_path, "wb") as fout:
            while True:
                chunk = await file.read(1024 * 1024)
                if not chunk:
                    break
                written += len(chunk)
                if written > MAX_SINGLE_FILE_BYTES:
                    raise HTTPException(
                        status_code=413,
                        detail=f"上传文件超过单文件上限 {MAX_SINGLE_FILE_BYTES / 1048576:.0f} MB。",
                    )
                fout.write(chunk)
        if dest_path.exists():
            dest_path.unlink()
        tmp_path.rename(dest_path)
    except Exception:
        tmp_path.unlink(missing_ok=True)
        raise

    prof = profile_directory(
        sample_dir=sample_dir,
        slug=ds["slug"],
        dataset_name=ds["name"],
        domain=ds["domain"],
        previews_dir=PREVIEWS_DIR,
    )
    if not prof["ok"]:
        with db_session() as conn:
            updated = update_dataset_fields(
                conn,
                dataset_id,
                {
                    "verification_status": "failed",
                    "verification_error": prof["error"],
                    "local_sample_path": str(sample_dir),
                    "profile": prof.get("profile") or {},
                },
            )
        return {"ok": False, "dataset": updated, "message": prof["error"]}

    enriched = analyze_with_rules(ds, profile=prof["profile"])
    with db_session() as conn:
        updated = update_dataset_fields(
            conn,
            dataset_id,
            {
                "verification_status": "profiled",
                "verification_error": "",
                "local_sample_path": str(sample_dir),
                "profile": prof["profile"],
                "preview_image_path": prof["preview_image_path"],
                "data_format": enriched["data_format"],
            },
        )
    return {"ok": True, "dataset": updated, "message": f"本地样本 {safe_name} 上传并剖析成功！"}
