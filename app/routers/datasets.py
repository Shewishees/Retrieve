"""Dataset search, CRUD, comparison, and export REST API routes."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query, Response

from app.db import (
    db_session,
    delete_dataset,
    get_dataset_by_id,
    list_import_notes,
    search_datasets,
    update_dataset_fields,
    upsert_dataset,
)
from app.models import CompareRequest, DatasetCreate, DatasetUpdate, ExportRequest
from app.services.analyzer import analyze_with_rules
from app.services.excel_importer import parse_size_field
from app.services.exporter import export_bibtex, export_csv, export_markdown
from app.taxonomy import RUN_TO_FAILURE_LABELS, SIZE_TIER_LABELS

router = APIRouter(prefix="/api", tags=["datasets"])


@router.get("/datasets")
def api_list_datasets(
    q: str = Query(default=""),
    exact: bool = Query(default=False),
    domain: str = Query(default=""),
    task: str = Query(default=""),
    signal: str = Query(default=""),
    run_to_failure: str = Query(default=""),
    size_tier: str = Query(default=""),
    verification_status: str = Query(default=""),
    custodian: str = Query(default=""),
    sort_by: str = Query(default="default"),
):
    with db_session() as conn:
        result = search_datasets(
            conn,
            q=q,
            exact_match=exact,
            domain=domain,
            task=task,
            signal=signal,
            run_to_failure=run_to_failure,
            size_tier=size_tier,
            verification_status=verification_status,
            custodian=custodian,
            sort_by=sort_by,
        )
    result["size_tier_labels"] = SIZE_TIER_LABELS
    result["rtf_labels"] = RUN_TO_FAILURE_LABELS
    return result


@router.get("/stats")
def api_stats():
    with db_session() as conn:
        result = search_datasets(conn)
        notes = list_import_notes(conn)
    return {
        "total": result["total_in_db"],
        "facets": result["facets"],
        "notes_count": len(notes),
    }


@router.get("/notes")
def api_notes():
    with db_session() as conn:
        return {"notes": list_import_notes(conn)}


@router.get("/datasets/{dataset_id}")
def api_get_dataset(dataset_id: int):
    with db_session() as conn:
        item = get_dataset_by_id(conn, dataset_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return item


@router.post("/datasets")
def api_create_dataset(body: DatasetCreate):
    payload = body.model_dump()
    payload["links"] = [lnk.model_dump() for lnk in body.links]
    if payload["links"] and not payload.get("primary_url"):
        payload["primary_url"] = payload["links"][0]["url"]
    if body.size_raw and body.size_bytes_max is None:
        size_info = parse_size_field(body.size_raw)
        payload.update(size_info)
    # Run rule enrichment for missing fields
    rule_analysis = analyze_with_rules(payload)
    for k, v in rule_analysis.items():
        if not payload.get(k) or (k == "run_to_failure" and payload[k] == "unknown"):
            payload[k] = v

    with db_session() as conn:
        did = upsert_dataset(conn, payload)
        created = get_dataset_by_id(conn, did)
    return created


@router.patch("/datasets/{dataset_id}")
def api_update_dataset(dataset_id: int, body: DatasetUpdate):
    updates = body.model_dump(exclude_none=True)
    if "links" in updates and body.links is not None:
        updates["links"] = [lnk.model_dump() for lnk in body.links]
    if "size_raw" in updates:
        updates.update(parse_size_field(updates["size_raw"]))
    with db_session() as conn:
        updated = update_dataset_fields(conn, dataset_id, updates)
    if updated is None:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return updated


@router.delete("/datasets/{dataset_id}")
def api_delete_dataset(dataset_id: int):
    with db_session() as conn:
        ok = delete_dataset(conn, dataset_id)
    if not ok:
        raise HTTPException(status_code=404, detail="Dataset not found")
    return {"deleted": True, "id": dataset_id}


@router.post("/datasets/compare")
def api_compare_datasets(body: CompareRequest):
    items = []
    with db_session() as conn:
        for did in body.ids:
            item = get_dataset_by_id(conn, did)
            if item is not None:
                items.append(item)
    if not items:
        raise HTTPException(status_code=404, detail="No matching datasets found")
    return {"items": items}


@router.post("/datasets/export")
def api_export_datasets(body: ExportRequest):
    with db_session() as conn:
        if body.ids:
            items = [x for did in body.ids if (x := get_dataset_by_id(conn, did)) is not None]
        else:
            items = search_datasets(conn)["items"]

    if body.format == "csv":
        data = export_csv(items)
        return Response(
            content=data,
            media_type="text/csv; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="phm_datasets.csv"'},
        )
    if body.format == "bibtex":
        bib = export_bibtex(items)
        return Response(
            content=bib.encode("utf-8"),
            media_type="application/x-bibtex; charset=utf-8",
            headers={"Content-Disposition": 'attachment; filename="phm_datasets.bib"'},
        )
    md = export_markdown(items)
    return Response(
        content=md.encode("utf-8"),
        media_type="text/markdown; charset=utf-8",
        headers={"Content-Disposition": 'attachment; filename="phm_datasets_report.md"'},
    )
