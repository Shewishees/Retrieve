"""Bootstrap SQLite DB with all 55 datasets and empirically verify 3 lightweight datasets per domain."""

from __future__ import annotations

import json
import sys
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from app.config import (
    DEFAULT_EXCEL_PATH,
    MAX_SINGLE_FILE_BYTES,
    MAX_TOTAL_DOWNLOAD_BYTES,
    PREVIEWS_DIR,
    SAMPLES_DIR,
    ensure_runtime_dirs,
)
from app.db import db_session, init_db, search_datasets, update_dataset_fields
from app.services.analyzer import analyze_with_rules
from app.services.downloader import download_dataset_sample
from app.services.excel_importer import import_parsed_to_db, parse_xlsx_xml
from app.services.profiler import profile_directory

# Ordered candidate list (domain, source_seq) from lightest/most stable to fallback
DOMAIN_CANDIDATES: dict[str, list[int]] = {
    "电池": [
        3,   # CALCE Battery Data Archive (single-cell lightweight zip e.g. CS2_35.zip)
        1,   # NASA Battery Data Set (~200 MB S3 direct zip)
        15,  # TBSI Sunwoda (Zenodo API single lightweight file)
        16,  # Panasonic 18650PF (Mendeley API)
        11,  # Tongji (Zenodo API)
    ],
    "发动机": [
        2,   # PHM08 Challenge (5.57 MB)
        10,  # UCI Gas Turbine CO/NOx (1 MB)
        11,  # Figshare Marine Diesel (688 KB)
        12,  # UCI Micro Gas Turbine (887.5 KB)
        9,   # UCI Naval Propulsion CBM (553.8 KB)
        1,   # NASA C-MAPSS FD001-FD004 (11.8 MB S3 zip)
        5,   # PHM 2025 Commercial Jet EHM (7.5 MB train S3 zip)
    ],
    "轴承": [
        17,  # JNU Bearing Dataset (~20.94 MB GitHub zip)
        19,  # DLR/Tekniker (~156.76 MB Mendeley -> 5.4MB mat)
        5,   # CWRU Bearing Fault Dataset (direct .mat from Case Western)
        12,  # HUST Practical Bearing (~24.23 MB Mendeley)
        13,  # SCA Industrial Bearing (Mendeley)
        7,   # Ottawa Constant Load Bearing (Mendeley)
        18,  # SEU DDS Bearing (GitHub)
        15,  # HUSTbearing (~13.04 MB GitHub zip - readme/images only)
    ],
}


def main() -> int:
    ensure_runtime_dirs()
    init_db()

    parsed = parse_xlsx_xml(DEFAULT_EXCEL_PATH)
    with db_session() as conn:
        stats = import_parsed_to_db(conn, parsed)
        all_res = search_datasets(conn)
        items = all_res["items"]

    print(
        f"[Import] Imported/updated {stats['imported']} datasets, "
        f"{stats['notes_saved']} footer notes. Total in DB: {all_res['total_in_db']}"
    )

    by_key = {(it["domain"], it["source_seq"]): it for it in items if it.get("source_seq") is not None}
    report: dict[str, list[dict]] = {"电池": [], "发动机": [], "轴承": []}

    for domain, seqs in DOMAIN_CANDIDATES.items():
        success_count = 0
        print(f"\n=== Verifying lightweight samples for domain: {domain} (target >= 3) ===")
        for seq in seqs:
            if success_count >= 3:
                break
            ds = by_key.get((domain, seq))
            if not ds:
                continue
            print(f"  -> Attempting #{seq} {ds['name']} ({ds['primary_url']}) ...")
            dl = download_dataset_sample(
                ds,
                max_single_bytes=MAX_SINGLE_FILE_BYTES,
                max_total_bytes=MAX_TOTAL_DOWNLOAD_BYTES,
                samples_root=SAMPLES_DIR,
            )
            if not dl["ok"]:
                reason = dl["error"]
                print(f"     [FAILED DOWNLOAD] {reason}")
                with db_session() as conn:
                    update_dataset_fields(
                        conn,
                        ds["id"],
                        {
                            "verification_status": "failed",
                            "verification_error": reason,
                        },
                    )
                report[domain].append(
                    {"seq": seq, "name": ds["name"], "status": "failed", "reason": reason}
                )
                continue

            prof = profile_directory(
                sample_dir=Path(dl["sample_dir"]),
                slug=ds["slug"],
                dataset_name=ds["name"],
                domain=ds["domain"],
                previews_dir=PREVIEWS_DIR,
            )
            if not prof["ok"]:
                reason = prof["error"]
                print(f"     [FAILED PROFILE] {reason}")
                with db_session() as conn:
                    update_dataset_fields(
                        conn,
                        ds["id"],
                        {
                            "verification_status": "failed",
                            "verification_error": reason,
                            "local_sample_path": dl["sample_dir"],
                            "profile": prof.get("profile") or {},
                        },
                    )
                report[domain].append(
                    {"seq": seq, "name": ds["name"], "status": "failed", "reason": reason}
                )
                continue

            # Enrich rule analysis with real profile info
            enriched = analyze_with_rules(ds, profile=prof["profile"])
            with db_session() as conn:
                update_dataset_fields(
                    conn,
                    ds["id"],
                    {
                        "verification_status": "profiled",
                        "verification_error": "",
                        "local_sample_path": dl["sample_dir"],
                        "profile": prof["profile"],
                        "preview_image_path": prof["preview_image_path"],
                        "data_format": enriched["data_format"],
                    },
                )
            success_count += 1
            print(
                f"     [OK #{success_count}] files={prof['profile']['total_files']}, "
                f"mb={prof['profile']['downloaded_mb']}, rep={prof['profile']['representative_file']}, "
                f"preview={prof['preview_image_path']}"
            )
            report[domain].append(
                {
                    "seq": seq,
                    "name": ds["name"],
                    "status": "profiled",
                    "downloaded_mb": prof["profile"]["downloaded_mb"],
                    "total_files": prof["profile"]["total_files"],
                    "representative_file": prof["profile"]["representative_file"],
                    "preview_image_path": prof["preview_image_path"],
                }
            )

    summary_path = BASE_DIR / "data" / "verification_report.json"
    summary_path.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print("\n=== Final Verification Summary ===")
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
