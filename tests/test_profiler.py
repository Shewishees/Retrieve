"""Unit tests for safe archive extraction, multi-format data profiling, download caps, and PNG plots."""

import io
import pickle
import zipfile
from pathlib import Path

import h5py
import numpy as np
import pytest
import scipy.io

from app.services.downloader import (
    _resolve_zenodo_files,
    extract_external_data_links_from_dir,
    stream_download_file,
)
from app.services.profiler import (
    UnsafeArchiveError,
    _RestrictedUnpickler,
    profile_directory,
    safe_extract_zip,
)


def test_profile_csv_whitespace_txt_and_png_preview(tmp_path: Path):
    sample_dir = tmp_path / "sample_cmapss"
    sample_dir.mkdir()
    previews_dir = tmp_path / "previews"

    # Space-delimited C-MAPSS style file
    rows = []
    for t in range(1, 80):
        vals = [1, t, 0.002, 0.0001, 100.0] + [500.0 + 0.3 * t + i * 0.1 for i in range(21)]
        rows.append(" ".join(str(x) for x in vals))
    (sample_dir / "train_FD001.txt").write_text("\n".join(rows), encoding="utf-8")

    res = profile_directory(
        sample_dir=sample_dir,
        slug="eng-01-cmapss",
        dataset_name="NASA C-MAPSS",
        domain="发动机",
        previews_dir=previews_dir,
    )
    assert res["ok"] is True
    assert res["profile"]["sample_summary"]["delimiter"] == "whitespace"
    assert res["profile"]["sample_summary"]["columns_count"] == 26
    assert (previews_dir / "eng-01-cmapss.png").exists()


def test_profiler_skips_unit_id_and_resetting_cycle_columns(tmp_path: Path):
    sample_dir = tmp_path / "sample_phm08"
    sample_dir.mkdir()
    previews_dir = tmp_path / "previews"

    rows = []
    for unit in range(1, 5):
        for cyc in range(1, 35):
            sensor_val = 518.67 + 0.08 * cyc + 0.35 * np.sin(cyc / 3.0) + unit * 0.2
            rows.append(f"{unit} {cyc} 0.0023 0.0001 {sensor_val:.4f}")
    (sample_dir / "train.txt").write_text("\n".join(rows), encoding="utf-8")

    res = profile_directory(
        sample_dir=sample_dir,
        slug="eng-02-phm08-test",
        dataset_name="PHM08 Challenge",
        domain="发动机",
        previews_dir=previews_dir,
    )
    assert res["ok"] is True
    selected = res["profile"]["sample_summary"]["selected_channel"]
    assert selected == "col_5"
    assert (previews_dir / "eng-02-phm08-test.png").exists()


def test_profile_mat_v5_and_v73_hdf5(tmp_path: Path):
    previews_dir = tmp_path / "previews"

    # MATLAB v5 .mat
    s_v5 = tmp_path / "mat_v5"
    s_v5.mkdir()
    scipy.io.savemat(str(s_v5 / "bearing.mat"), {"DE_time": np.sin(np.linspace(0, 20, 400))})
    r5 = profile_directory(s_v5, "brg-v5", "CWRU Bearing", "轴承", previews_dir=previews_dir)
    assert r5["ok"] is True
    assert "v5/v7" in r5["profile"]["sample_summary"]["format"]
    assert (previews_dir / "brg-v5.png").exists()

    # MATLAB v7.3 (HDF5) .mat
    s_v73 = tmp_path / "mat_v73"
    s_v73.mkdir()
    with h5py.File(str(s_v73 / "battery_v73.mat"), "w") as hf:
        hf.create_dataset("capacity", data=np.linspace(2.0, 1.4, 150))
    r73 = profile_directory(s_v73, "bat-v73", "Battery v7.3", "电池", previews_dir=previews_dir)
    assert r73["ok"] is True
    assert "HDF5" in r73["profile"]["sample_summary"]["format"]
    assert (previews_dir / "bat-v73.png").exists()


def test_zip_slip_and_zip_bomb_protection(tmp_path: Path):
    # Zip-slip test
    slip_zip = tmp_path / "slip.zip"
    with zipfile.ZipFile(slip_zip, "w") as zf:
        zf.writestr("../../evil.txt", "pwned")
    with pytest.raises(UnsafeArchiveError, match="zip-slip"):
        safe_extract_zip(slip_zip, tmp_path / "out_slip")

    # Zip-bomb test (total extracted bytes cap)
    bomb_zip = tmp_path / "bomb.zip"
    with zipfile.ZipFile(bomb_zip, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("big.txt", "A" * 50000)
    with pytest.raises(UnsafeArchiveError, match="压缩炸弹"):
        safe_extract_zip(
            bomb_zip,
            tmp_path / "out_bomb",
            max_single_bytes=1024,
            max_total_bytes=2048,
        )


def test_nested_zip_extraction_and_download_byte_cap(tmp_path: Path, monkeypatch):
    # Nested zip (like NASA Battery archive)
    inner = tmp_path / "inner.zip"
    with zipfile.ZipFile(inner, "w") as zf:
        zf.writestr("cell.csv", "cycle,capacity\n" + "\n".join(f"{i},{2.0 - i*0.01}" for i in range(1, 40)))
    outer = tmp_path / "sample_nested" / "outer.zip"
    outer.parent.mkdir()
    with zipfile.ZipFile(outer, "w") as zf:
        zf.write(inner, arcname="cell_bundle.zip")

    res = profile_directory(outer.parent, "bat-nested", "Nested Battery", "电池", previews_dir=tmp_path / "prev")
    assert res["ok"] is True
    assert "cell.csv" in res["profile"]["representative_file"]

    # Download size cap rejection via mocked httpx stream
    class FakeResp:
        status_code = 200
        headers = {"content-length": "5000000", "content-type": "application/zip"}

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def iter_bytes(self, chunk_size=1024):
            yield b"x" * 5000

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def stream(self, method, url):
            return FakeResp()

    monkeypatch.setattr("app.services.downloader.httpx.Client", FakeClient)
    dl = stream_download_file(
        "https://example.com/huge.zip",
        tmp_path / "dl",
        max_single_bytes=1024 * 1024,
        samples_root=tmp_path,
    )
    assert dl["ok"] is False
    assert "超过单文件上限" in dl["error"]


def test_profiler_rejects_code_only_repo_without_placeholder(tmp_path: Path):
    sample_dir = tmp_path / "code_only"
    sample_dir.mkdir()
    previews_dir = tmp_path / "previews"
    (sample_dir / "requirements.txt").write_text(
        "numpy==1.26.4\npandas==2.2.0\ntorch==2.2.1\nmatplotlib==3.8.3\nscipy==1.12.0\n" * 4,
        encoding="utf-8",
    )
    (sample_dir / "train.py").write_text("print('hello')\n", encoding="utf-8")
    (sample_dir / "README.md").write_text("# Code only repo\n", encoding="utf-8")

    res = profile_directory(sample_dir, "code-only", "Code Only Repo", "电池", previews_dir=previews_dir)
    assert res["ok"] is False
    assert not (previews_dir / "code-only.png").exists()


def test_profile_batterylife_pkl_and_unsafe_pickle_blocked(tmp_path: Path):
    sample_dir = tmp_path / "bat_pkl"
    sample_dir.mkdir()
    previews_dir = tmp_path / "previews"

    cycles = []
    t = np.linspace(0, 3600, 120)
    for c in range(1, 25):
        cap = 2.0 - 0.015 * c
        cycles.append(
            {
                "cycle_number": c,
                "discharge_capacity_in_Ah": np.linspace(0.0, cap, 120),
                "voltage_in_V": 4.2 - 1.2 * (t / 3600.0) + 0.02 * np.sin(t / 300.0),
                "current_in_A": np.full(120, -1.0),
                "time_in_s": t,
            }
        )
    cell_obj = {
        "cell_id": "UL_PUR_cell_1",
        "nominal_capacity_in_Ah": 2.0,
        "form_factor": "18650",
        "cathode_material": "NMC",
        "anode_material": "Graphite",
        "cycle_data": cycles,
    }
    with open(sample_dir / "UL_PUR_cell_1.pkl", "wb") as f:
        pickle.dump(cell_obj, f)

    res = profile_directory(sample_dir, "bat-pkl", "BatteryLife Sample", "电池", previews_dir=previews_dir)
    assert res["ok"] is True
    assert res["profile"]["sample_summary"]["format"] == ".pkl (BatteryLife)"
    assert res["profile"]["sample_summary"]["cell_id"] == "UL_PUR_cell_1"
    assert len(res["profile"]["sample_summary"]["numeric_stats"]) >= 2
    assert (previews_dir / "bat-pkl.png").exists()

    class _EvilPayload:
        def __reduce__(self):
            return (eval, ("1+1",))

    evil_bytes = pickle.dumps(_EvilPayload())
    with pytest.raises(pickle.UnpicklingError):
        _RestrictedUnpickler(io.BytesIO(evil_bytes)).load()


def test_resolve_zenodo_files_prefers_data_zip_over_readme_and_labels(monkeypatch):
    class FakeResp:
        status_code = 200

        def json(self):
            return {
                "files": [
                    {"key": "Life labels.zip", "size": 12_000, "links": {"self": "https://zenodo.org/files/labels.zip"}},
                    {"key": "READMEs.zip", "size": 16_000, "links": {"self": "https://zenodo.org/files/readmes.zip"}},
                    {"key": "MATR.zip", "size": 4_600 * 1024 * 1024, "links": {"self": "https://zenodo.org/files/matr.zip"}},
                    {"key": "CALB.zip", "size": 12 * 1024 * 1024, "links": {"self": "https://zenodo.org/files/calb.zip"}},
                    {"key": "UL_PUR.zip", "size": 5_700 * 1024, "links": {"self": "https://zenodo.org/files/ul_pur.zip"}},
                ]
            }

    class FakeClient:
        def __init__(self, **kwargs):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def get(self, url):
            return FakeResp()

    monkeypatch.setattr("app.services.downloader.httpx.Client", FakeClient)
    targets, err = _resolve_zenodo_files("https://zenodo.org/records/19688272", 300 * 1024 * 1024)
    assert err == ""
    assert [t["filename"] for t in targets[:2]] == ["UL_PUR.zip", "CALB.zip"]


def test_extract_external_data_links_from_dir_batterylife_readme(tmp_path: Path):
    sub = tmp_path / "repo"
    sub.mkdir()
    (sub / "README.md").write_text(
        "Download processed datasets from [Zenodo](https://zenodo.org/records/19688272).\n"
        "Farasis raw: https://doi.org/10.5281/zenodo.17654407.\n",
        encoding="utf-8",
    )
    links = extract_external_data_links_from_dir(tmp_path)
    assert links[0] == "https://zenodo.org/records/19688272"
    assert "https://zenodo.org/records/17654407" in links
