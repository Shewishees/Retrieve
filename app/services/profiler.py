"""Safe archive unpacker (zip-slip & zip-bomb guards), multi-format profiler, and Matplotlib preview plotter."""

from __future__ import annotations

import csv
import importlib
import io
import pickle
import zipfile
from collections import Counter
from pathlib import Path
from typing import Any

import h5py
import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt
import numpy as np
import scipy.io

from app.config import (
    MAX_EXTRACT_FILES,
    MAX_EXTRACT_SINGLE_FILE_BYTES,
    MAX_EXTRACT_TOTAL_BYTES,
    MAX_ZIP_NEST_DEPTH,
    PREVIEWS_DIR,
)
from app.services.excel_importer import parse_xlsx_xml

plt.rcParams["font.sans-serif"] = ["Microsoft YaHei", "SimHei", "DejaVu Sans"]
plt.rcParams["axes.unicode_minus"] = False

_IGNORED_NAMES = {"manifest.json"}
_DATA_EXTENSIONS = {".csv", ".txt", ".tsv", ".dat", ".mat", ".h5", ".hdf5", ".xlsx", ".pkl"}

_SAFE_PICKLE_GLOBALS: dict[str, set[str]] = {
    "builtins": {
        "dict",
        "list",
        "tuple",
        "set",
        "frozenset",
        "bytes",
        "bytearray",
        "complex",
        "slice",
        "range",
        "float",
        "int",
        "str",
        "bool",
    },
    "collections": {"OrderedDict"},
    "codecs": {"encode"},
    "_codecs": {"encode"},
    "numpy": {
        "_reconstruct",
        "scalar",
        "ndarray",
        "dtype",
        "float16",
        "float32",
        "float64",
        "int8",
        "int16",
        "int32",
        "int64",
        "uint8",
        "uint16",
        "uint32",
        "uint64",
        "bool_",
        "nan",
    },
}
for _np_mod in (
    "numpy.core.multiarray",
    "numpy._core.multiarray",
    "numpy.core.numeric",
    "numpy._core.numeric",
    "numpy.ma.core",
):
    _SAFE_PICKLE_GLOBALS[_np_mod] = _SAFE_PICKLE_GLOBALS["numpy"]


class _RestrictedUnpickler(pickle.Unpickler):
    """Restricted unpickler allowing only pure-data builtins and NumPy array constructors."""

    def find_class(self, module: str, name: str) -> Any:
        allowed = _SAFE_PICKLE_GLOBALS.get(module)
        if allowed is None or name not in allowed:
            raise pickle.UnpicklingError(f"已拦截不安全的 pickle 对象: {module}.{name}")
        try:
            mod = importlib.import_module(module)
        except ModuleNotFoundError:
            if module.startswith("numpy._core"):
                mod = importlib.import_module(module.replace("numpy._core", "numpy.core", 1))
            elif module.startswith("numpy.core"):
                mod = importlib.import_module(module.replace("numpy.core", "numpy._core", 1))
            else:
                raise
        return getattr(mod, name)


class UnsafeArchiveError(ValueError):
    """Raised when an archive violates zip-slip or zip-bomb safety limits."""


def safe_extract_zip(
    zip_path: Path,
    dest_dir: Path,
    depth: int = 0,
    max_depth: int = MAX_ZIP_NEST_DEPTH,
    max_single_bytes: int = MAX_EXTRACT_SINGLE_FILE_BYTES,
    max_total_bytes: int = MAX_EXTRACT_TOTAL_BYTES,
    max_files: int = MAX_EXTRACT_FILES,
) -> dict[str, Any]:
    """
    Safely extract a ZIP archive with strict zip-slip and zip-bomb checks.
    Supports limited nested ZIP extraction (e.g. NASA Battery nested cell zips).
    """
    dest_dir.mkdir(parents=True, exist_ok=True)
    dest_resolved = dest_dir.resolve()
    extracted_files: list[Path] = []
    total_bytes = 0
    file_count = 0
    nested_truncated = False

    def _extract_one(zp: Path, target_dir: Path, cur_depth: int) -> None:
        nonlocal total_bytes, file_count, nested_truncated
        target_resolved = target_dir.resolve()
        nested_zips_seen = 0

        with zipfile.ZipFile(zp, "r") as zf:
            for info in zf.infolist():
                if info.is_dir():
                    continue
                if info.file_size > max_single_bytes:
                    raise UnsafeArchiveError(
                        f"压缩炸弹拦截：成员 {info.filename} 声明解压大小 {info.file_size / 1048576:.1f} MB 超过单文件上限。"
                    )
                file_count += 1
                if file_count > max_files:
                    raise UnsafeArchiveError(f"压缩包文件数超过上限 ({max_files})，已中止解压。")

                rel_name = info.filename.lstrip("/\\")
                out_path = (target_dir / rel_name).resolve()
                if not out_path.is_relative_to(target_resolved) or not out_path.is_relative_to(dest_resolved):
                    raise UnsafeArchiveError(f"路径穿越 (zip-slip) 拦截：{info.filename}")

                out_path.parent.mkdir(parents=True, exist_ok=True)
                member_written = 0
                with zf.open(info, "r") as src, open(out_path, "wb") as dst:
                    while True:
                        chunk = src.read(65536)
                        if not chunk:
                            break
                        member_written += len(chunk)
                        total_bytes += len(chunk)
                        if member_written > max_single_bytes:
                            raise UnsafeArchiveError(
                                f"压缩炸弹拦截：成员 {info.filename} 实际解压流超过单文件上限。"
                            )
                        if total_bytes > max_total_bytes:
                            raise UnsafeArchiveError(
                                f"压缩炸弹拦截：总解压体积超过上限 {max_total_bytes / 1048576:.1f} MB。"
                            )
                        dst.write(chunk)

                extracted_files.append(out_path)
                if out_path.suffix.lower() == ".zip" and cur_depth + 1 < max_depth:
                    # For repositories containing many nested cell zips, unpack up to 2 representative zips
                    if nested_zips_seen < 2:
                        nested_zips_seen += 1
                        sub_dir = out_path.parent / f"_{out_path.stem}_unzipped"
                        _extract_one(out_path, sub_dir, cur_depth + 1)
                    else:
                        nested_truncated = True

    _extract_one(zip_path, dest_dir, depth)
    return {
        "extracted_count": len(extracted_files),
        "total_extracted_bytes": total_bytes,
        "nested_truncated": nested_truncated,
    }


_INDEX_NAME_PATTERNS = {
    "id",
    "unit",
    "unit_id",
    "engine_id",
    "cell_id",
    "bearing_id",
    "index",
    "idx",
    "row",
    "seq",
    "no",
    "num",
    "cycle",
    "step",
    "time",
    "timestamp",
    "date",
    "sample",
    "setting",
    "op_setting",
    "os1",
    "os2",
    "os3",
}

_PHYSICAL_NAME_HINTS = (
    "volt",
    "curr",
    "cap",
    "soh",
    "soc",
    "temp",
    "vib",
    "acc",
    "rpm",
    "speed",
    "torque",
    "press",
    "co",
    "nox",
    "decay",
    "turb",
    "comp",
    "gt",
    "de",
    "fe",
    "ba",
    "ch",
    "sensor",
    "s2",
    "s3",
    "s4",
    "s7",
    "s9",
    "s11",
    "s12",
    "s14",
    "s15",
)


def _is_index_or_id_column(name: str, arr: np.ndarray) -> bool:
    """Detect monotonically increasing IDs, constant-step indices, or resetting cycle counters."""
    low = (name or "").strip().lower()
    if any(
        low == pat or low.startswith(f"{pat}_") or low.endswith(f"_{pat}")
        for pat in _INDEX_NAME_PATTERNS
    ):
        return True

    if arr.size < 8:
        return False

    diffs = np.diff(arr)
    is_integer_like = bool(np.all(np.abs(arr - np.round(arr)) < 1e-6))

    # Purely non-decreasing arithmetic or integer index sequence (e.g. 1..N or timestamps)
    if bool(np.all(diffs >= -1e-12)):
        mean_diff = float(np.mean(diffs))
        std_diff = float(np.std(diffs))
        if mean_diff > 0 and (std_diff / (abs(mean_diff) + 1e-12)) < 1e-3:
            return True
        # Step-like unit ID column (e.g. C-MAPSS/PHM08 col_1: 1,1,1...,2,2,2...)
        if is_integer_like and arr.min() >= 0:
            zero_ratio = float(np.mean(np.abs(diffs) < 1e-9))
            pos_small = bool(np.all((diffs == 0) | ((diffs >= 1) & (diffs <= 5))))
            if zero_ratio >= 0.85 and pos_small:
                return True

    # Resetting cycle counter (e.g. C-MAPSS/PHM08 col_2: 1..192, 1..220)
    if is_integer_like and arr.min() >= 0:
        inc_one_ratio = float(np.mean(np.abs(diffs - 1.0) < 1e-6))
        if inc_one_ratio >= 0.80:
            return True

    return False


def _score_physical_column(name: str, arr: np.ndarray) -> float:
    """Score a numeric column for physical signal richness; higher is better."""
    std_val = float(arr.std())
    if arr.size < 10 or std_val <= 1e-9:
        return -1.0
    if _is_index_or_id_column(name, arr):
        return -1.0

    unique_ratio = float(np.unique(np.round(arr, 6)).size) / float(arr.size)
    is_integer_like = bool(np.all(np.abs(arr - np.round(arr)) < 1e-6))
    cv = std_val / (abs(float(arr.mean())) + 1e-9)

    score = min(unique_ratio, 1.0) * 10.0 + min(cv, 2.0) * 3.0
    if not is_integer_like:
        score += 5.0
    low = (name or "").strip().lower()
    if any(hint in low for hint in _PHYSICAL_NAME_HINTS):
        score += 4.0
    return score


def _profile_delimited(path: Path) -> tuple[dict[str, Any], np.ndarray | None, str]:
    raw_bytes = path.read_bytes()[: 8 * 1024 * 1024]
    text = raw_bytes.decode("utf-8-sig", errors="replace")
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines:
        return {"rows": 0, "cols": 0}, None, ""

    first = lines[0]
    if "," in first:
        delimiter = ","
    elif "\t" in first:
        delimiter = "\t"
    else:
        delimiter = None  # whitespace-separated (e.g., NASA C-MAPSS)

    rows_parsed: list[list[str]] = []
    if delimiter:
        reader = csv.reader(io.StringIO("\n".join(lines[:3000])), delimiter=delimiter)
        rows_parsed = [r for r in reader if r]
    else:
        rows_parsed = [ln.split() for ln in lines[:3000]]

    if not rows_parsed:
        return {"rows": 0, "cols": 0}, None, ""

    # Check if row 0 is header or numeric
    def _is_num(val: str) -> bool:
        try:
            float(val)
            return True
        except ValueError:
            return False

    has_header = not all(_is_num(c) for c in rows_parsed[0][: min(5, len(rows_parsed[0]))])
    headers = rows_parsed[0] if has_header else [f"col_{i+1}" for i in range(len(rows_parsed[0]))]
    data_rows = rows_parsed[1:] if has_header else rows_parsed

    col_count = len(headers)
    missing = 0
    total_cells = 0
    numeric_cols: dict[int, list[float]] = {i: [] for i in range(col_count)}

    for r in data_rows[:2000]:
        for i in range(col_count):
            total_cells += 1
            val = r[i].strip() if i < len(r) else ""
            if val == "" or val.lower() in ("nan", "na", "null"):
                missing += 1
                continue
            try:
                f = float(val)
                if np.isfinite(f):
                    numeric_cols[i].append(f)
            except ValueError:
                pass

    col_stats: list[dict[str, Any]] = []
    best_series: np.ndarray | None = None
    best_label = ""
    best_score = -1.0
    for i, name in enumerate(headers[:28]):
        vals = numeric_cols[i]
        if vals:
            arr = np.asarray(vals, dtype=float)
            col_stats.append(
                {
                    "column": name,
                    "mean": round(float(arr.mean()), 4),
                    "std": round(float(arr.std()), 4),
                    "min": round(float(arr.min()), 4),
                    "max": round(float(arr.max()), 4),
                }
            )
            sc = _score_physical_column(name, arr)
            if sc > best_score:
                best_score = sc
                best_series = arr
                best_label = name

    if best_series is None:
        # Fallback: pick last non-constant numeric column (avoids col_0 index in 2-col files)
        for i in range(col_count - 1, -1, -1):
            vals = numeric_cols[i]
            if len(vals) >= 5:
                arr = np.asarray(vals, dtype=float)
                if float(arr.std()) > 1e-9:
                    best_series = arr
                    best_label = headers[i]
                    break

    summary = {
        "format": path.suffix.lower(),
        "delimiter": "whitespace" if delimiter is None else repr(delimiter),
        "has_header": has_header,
        "sampled_rows": len(data_rows),
        "columns_count": col_count,
        "columns": headers[:24],
        "selected_channel": best_label,
        "missing_ratio": round(missing / max(total_cells, 1), 4),
        "numeric_stats": col_stats[:8],
    }
    return summary, best_series, best_label


def _extract_numeric_1d_from_obj(obj: Any, depth: int = 0) -> tuple[np.ndarray | None, str]:
    if depth > 4:
        return None, ""
    if isinstance(obj, np.ndarray):
        if np.issubdtype(obj.dtype, np.number) and obj.size >= 10:
            flat = np.asarray(obj, dtype=float).ravel()
            flat = flat[np.isfinite(flat)]
            if flat.size >= 10 and float(flat.std()) > 0:
                return flat[:4000], f"array{obj.shape}"
        if obj.dtype == object and obj.size > 0:
            for item in obj.flat[:6]:
                arr, lbl = _extract_numeric_1d_from_obj(item, depth + 1)
                if arr is not None:
                    return arr, lbl
        if obj.dtype.names:
            for field in obj.dtype.names:
                arr, lbl = _extract_numeric_1d_from_obj(obj[field], depth + 1)
                if arr is not None:
                    return arr, f"{field} ({lbl})" if lbl else field
    return None, ""


def _profile_mat(path: Path) -> tuple[dict[str, Any], np.ndarray | None, str]:
    # Try v5/v7 via scipy first, fallback to h5py for MATLAB v7.3
    try:
        mat = scipy.io.loadmat(str(path), squeeze_me=True, struct_as_record=False)
        vars_info: list[dict[str, Any]] = []
        series: np.ndarray | None = None
        series_label = ""
        for k, v in mat.items():
            if k.startswith("__"):
                continue
            if isinstance(v, np.ndarray):
                vars_info.append({"name": k, "shape": list(v.shape), "dtype": str(v.dtype)})
                if series is None:
                    arr, lbl = _extract_numeric_1d_from_obj(v)
                    if arr is not None:
                        series, series_label = arr, f"{k} ({lbl})"
            else:
                attrs = [a for a in dir(v) if not a.startswith("_")]
                vars_info.append({"name": k, "type": type(v).__name__, "fields": attrs[:12]})
                if series is None:
                    for a in attrs[:10]:
                        val = getattr(v, a, None)
                        arr, lbl = _extract_numeric_1d_from_obj(val)
                        if arr is not None:
                            series, series_label = arr, f"{k}.{a}"
                            break
        return {"format": ".mat (v5/v7)", "variables": vars_info[:15]}, series, series_label
    except NotImplementedError:
        pass
    except Exception as exc:
        # Check if HDF5 signature
        if not h5py.is_hdf5(str(path)):
            return {"format": ".mat", "error": str(exc)}, None, ""

    return _profile_h5(path, format_label=".mat (v7.3 HDF5)")


def _profile_h5(path: Path, format_label: str = ".h5") -> tuple[dict[str, Any], np.ndarray | None, str]:
    datasets_info: list[dict[str, Any]] = []
    series: np.ndarray | None = None
    series_label = ""
    with h5py.File(str(path), "r") as f:
        def _visit(name: str, obj: Any) -> None:
            nonlocal series, series_label
            if isinstance(obj, h5py.Dataset):
                datasets_info.append({"name": name, "shape": list(obj.shape), "dtype": str(obj.dtype)})
                if series is None and np.issubdtype(obj.dtype, np.number) and obj.size >= 10:
                    data = np.asarray(obj[()], dtype=float).ravel()
                    data = data[np.isfinite(data)]
                    if data.size >= 10:
                        series = data[:4000]
                        series_label = name
        f.visititems(_visit)
    return {"format": format_label, "datasets": datasets_info[:20]}, series, series_label


def _profile_xlsx_data(path: Path) -> tuple[dict[str, Any], np.ndarray | None, str]:
    """Inspect numeric columns inside an .xlsx data file via XML (no openpyxl)."""
    import xml.etree.ElementTree as ET

    ns = {"m": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
    with zipfile.ZipFile(path, "r") as zf:
        sheets = [n for n in zf.namelist() if n.startswith("xl/worksheets/sheet") and n.endswith(".xml")]
        if not sheets:
            return {"format": ".xlsx", "sheets": 0}, None, ""
        best_sheets_cols: dict[str, list[float]] = {}
        best_rows_count = 0
        for s_name in sorted(sheets)[:5]:
            root = ET.fromstring(zf.read(s_name))
            cols: dict[str, list[float]] = {}
            rows_count = 0
            for row in root.findall(".//m:sheetData/m:row", ns):
                rows_count += 1
                if rows_count > 1200:
                    continue
                for c in row.findall("m:c", ns):
                    ref = c.attrib.get("r", "")
                    col = "".join(ch for ch in ref if ch.isalpha())
                    t = c.attrib.get("t", "")
                    v = c.find("m:v", ns)
                    if t != "s" and v is not None and v.text:
                        try:
                            val = float(v.text)
                            if np.isfinite(val):
                                cols.setdefault(col, []).append(val)
                        except ValueError:
                            pass
            if sum(len(v) for v in cols.values()) > sum(len(v) for v in best_sheets_cols.values()):
                best_sheets_cols = cols
                best_rows_count = rows_count
        cols = best_sheets_cols
        rows_count = best_rows_count
        best_col = ""
        best_arr: np.ndarray | None = None
        best_score = -1.0
        for col, vals in cols.items():
            if len(vals) >= 15:
                arr = np.asarray(vals, dtype=float)
                sc = _score_physical_column(f"Column {col}", arr)
                if sc > best_score:
                    best_score = sc
                    best_col = f"Column {col}"
                    best_arr = arr
        if best_arr is None:
            for col, vals in reversed(list(cols.items())):
                if len(vals) >= 15:
                    arr = np.asarray(vals, dtype=float)
                    if float(arr.std()) > 1e-9:
                        best_col = f"Column {col}"
                        best_arr = arr
                        break
        return {
            "format": ".xlsx",
            "sheets_count": len(sheets),
            "sampled_rows": rows_count,
            "numeric_columns": list(cols.keys())[:15],
            "selected_channel": best_col,
        }, best_arr, best_col


def _extract_numeric_1d_from_python_obj(
    obj: Any, path_label: str = "", depth: int = 0
) -> tuple[np.ndarray | None, str]:
    """Recursively extract a 1D non-constant finite numeric array from generic Python objects."""
    if depth > 4:
        return None, ""
    if isinstance(obj, np.ndarray):
        return _extract_numeric_1d_from_obj(obj, depth)
    if isinstance(obj, dict):
        for k, v in list(obj.items())[:24]:
            next_label = f"{path_label}.{k}" if path_label else str(k)
            arr, lbl = _extract_numeric_1d_from_python_obj(v, next_label, depth + 1)
            if arr is not None:
                return arr, next_label if not lbl else f"{next_label} ({lbl})"
        return None, ""
    if isinstance(obj, (list, tuple)) and obj:
        if all(isinstance(x, (int, float, np.number)) and not isinstance(x, bool) for x in obj[:30]):
            try:
                arr = np.asarray(obj, dtype=float).ravel()
                arr = arr[np.isfinite(arr)]
                if arr.size >= 10 and float(arr.std()) > 0:
                    return arr[:4000], path_label or "list"
            except Exception:
                pass
        for idx, item in enumerate(obj[:6]):
            next_label = f"{path_label}[{idx}]" if path_label else f"[{idx}]"
            arr, lbl = _extract_numeric_1d_from_python_obj(item, next_label, depth + 1)
            if arr is not None:
                return arr, lbl or next_label
    return None, ""


def _safe_float_array(val: Any) -> np.ndarray | None:
    if val is None:
        return None
    try:
        arr = np.asarray(val, dtype=float).ravel()
    except (TypeError, ValueError):
        return None
    arr = arr[np.isfinite(arr)]
    return arr if arr.size > 0 else None


def _stat_entry(column: str, arr: np.ndarray) -> dict[str, Any]:
    return {
        "column": column,
        "mean": round(float(arr.mean()), 4),
        "std": round(float(arr.std()), 4),
        "min": round(float(arr.min()), 4),
        "max": round(float(arr.max()), 4),
    }


def _profile_pkl(
    path: Path,
) -> tuple[dict[str, Any], np.ndarray | None, str, np.ndarray | None, str, str, str]:
    """Safely inspect a .pkl file (BatteryLife/BatteryML cell dict or generic numeric pickle)."""
    try:
        with open(path, "rb") as f:
            obj = _RestrictedUnpickler(f).load()
    except Exception as exc:
        return {"format": ".pkl", "error": str(exc)}, None, "", None, "", "", "Sample Index"

    if isinstance(obj, dict) and isinstance(obj.get("cycle_data"), list) and obj["cycle_data"]:
        cycle_data = obj["cycle_data"]
        cap_values: list[float] = []
        cap_key_used = "discharge_capacity_in_Ah"
        rep_cycle: dict[str, Any] | None = None
        rep_cyc_no: Any = 1
        rep_volt: np.ndarray | None = None
        rep_signal_label = "Voltage (V)"

        for idx, cyc in enumerate(cycle_data, start=1):
            if not isinstance(cyc, dict):
                continue
            dcap = _safe_float_array(cyc.get("discharge_capacity_in_Ah"))
            if dcap is not None:
                pos = dcap[dcap > 0]
                if pos.size > 0:
                    cap_values.append(float(np.max(pos)))
                    cap_key_used = "discharge_capacity_in_Ah"
            else:
                ccap = _safe_float_array(cyc.get("charge_capacity_in_Ah"))
                if ccap is not None:
                    pos = ccap[ccap > 0]
                    if pos.size > 0:
                        cap_values.append(float(np.max(pos)))
                        cap_key_used = "charge_capacity_in_Ah"

            v_arr = _safe_float_array(cyc.get("voltage_in_V"))
            sig_lbl = "Voltage (V)"
            if v_arr is None:
                v_arr = _safe_float_array(cyc.get("current_in_A"))
                sig_lbl = "Current (A)"

            if v_arr is not None:
                if rep_volt is None or (rep_volt.size < 20 and v_arr.size >= 20) or (
                    rep_volt.size < 20 and v_arr.size > rep_volt.size
                ):
                    rep_cycle = cyc
                    rep_cyc_no = cyc.get("cycle_number", idx)
                    rep_volt = v_arr[:2500]
                    rep_signal_label = sig_lbl

        cap_series = np.asarray(cap_values, dtype=float) if cap_values else None
        primary_series: np.ndarray | None = None
        primary_label = ""
        x_label = "Sample Index"
        secondary_series: np.ndarray | None = None
        secondary_label = ""
        secondary_title = ""

        if cap_series is not None and cap_series.size >= 2 and float(cap_series.std()) > 1e-9:
            primary_series = cap_series
            primary_label = (
                "Discharge Capacity (Ah)"
                if cap_key_used == "discharge_capacity_in_Ah"
                else "Charge Capacity (Ah)"
            )
            x_label = "Cycle Index"
            if rep_volt is not None and rep_volt.size >= 2 and float(rep_volt.std()) > 1e-9:
                secondary_series = rep_volt
                secondary_label = rep_signal_label
                kind_name = "Voltage" if "Voltage" in rep_signal_label else "Current"
                secondary_title = f"Representative Cycle #{rep_cyc_no} {kind_name}"
        elif rep_volt is not None and rep_volt.size >= 2 and float(rep_volt.std()) > 1e-9:
            primary_series = rep_volt
            primary_label = rep_signal_label
        else:
            arr, lbl = _extract_numeric_1d_from_python_obj(obj)
            if arr is not None:
                primary_series = arr
                primary_label = lbl

        first_dict = rep_cycle or next((c for c in cycle_data if isinstance(c, dict)), {})
        rep_keys = list(first_dict.keys())
        numeric_stats: list[dict[str, Any]] = []
        if cap_series is not None and cap_series.size > 0:
            numeric_stats.append(_stat_entry(f"{cap_key_used} (per-cycle)", cap_series))
        if rep_cycle is not None:
            for col_name in ("voltage_in_V", "current_in_A", "temperature_in_C"):
                col_arr = _safe_float_array(rep_cycle.get(col_name))
                if col_arr is not None:
                    numeric_stats.append(_stat_entry(col_name, col_arr))

        summary: dict[str, Any] = {
            "format": ".pkl (BatteryLife)",
            "cell_id": str(obj.get("cell_id") or path.stem),
            "sampled_rows": len(cycle_data),
            "columns_count": len(rep_keys),
            "columns": rep_keys[:24],
            "selected_channel": primary_label,
            "numeric_stats": numeric_stats[:8],
        }
        for meta_key in ("nominal_capacity_in_Ah", "form_factor", "cathode_material", "anode_material"):
            val = obj.get(meta_key)
            if val is not None and val != "":
                summary[meta_key] = val

        return (
            summary,
            primary_series,
            primary_label,
            secondary_series,
            secondary_label,
            secondary_title,
            x_label,
        )

    arr, lbl = _extract_numeric_1d_from_python_obj(obj)
    keys = [str(k) for k in list(obj.keys())[:24]] if isinstance(obj, dict) else []
    summary = {
        "format": ".pkl",
        "type": type(obj).__name__,
        "columns": keys,
        "selected_channel": lbl,
        "numeric_stats": [_stat_entry(lbl or "value", arr)] if arr is not None else [],
    }
    return summary, arr, lbl, None, "", "", "Sample Index"


def render_preview_chart(
    slug: str,
    dataset_name: str,
    domain: str,
    rep_file_name: str,
    series: np.ndarray | None,
    series_label: str,
    previews_dir: Path = PREVIEWS_DIR,
    x_label: str = "Sample Index",
    secondary_series: np.ndarray | None = None,
    secondary_label: str = "",
    secondary_title: str = "",
) -> str:
    """Render a clean Apple-aligned Matplotlib PNG preview chart and return its URL path."""
    previews_dir.mkdir(parents=True, exist_ok=True)
    out_file = previews_dir / f"{slug}.png"

    has_secondary = secondary_series is not None and secondary_series.size >= 2
    has_fft = not has_secondary and series is not None and series.size >= 64 and domain == "轴承"
    fig, axes = plt.subplots(
        1,
        2 if (has_secondary or has_fft) else 1,
        figsize=(9.2, 3.8),
        dpi=140,
        facecolor="#FFFFFF",
    )
    if not isinstance(axes, np.ndarray):
        axes = np.array([axes])

    ax = axes[0]
    ax.set_facecolor("#FFFFFF")
    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)
    for spine in ("left", "bottom"):
        ax.spines[spine].set_color("#D2D2D7")

    if series is not None and series.size >= 2:
        y = series[:2500]
        ax.plot(np.arange(y.size), y, color="#0071E3", linewidth=1.25)
        chan_note = f" [{series_label}]" if series_label else ""
        ax.set_title(
            f"{dataset_name[:36]}{chan_note}",
            fontsize=11,
            fontweight="bold",
            color="#1D1D1F",
            pad=10,
        )
        ax.set_xlabel(x_label or "Sample Index", fontsize=9, color="#6E6E73")
        ax.set_ylabel(series_label or "Value", fontsize=9, color="#6E6E73")
        ax.tick_params(colors="#6E6E73", labelsize=8.5)
        ax.grid(True, linestyle="--", linewidth=0.6, color="#E5E5EA", alpha=0.9)
        ax.text(
            0.015,
            0.96,
            f"File: {rep_file_name} | n={series.size}",
            transform=ax.transAxes,
            fontsize=8,
            color="#424245",
            verticalalignment="top",
            bbox=dict(
                boxstyle="round,pad=0.3",
                facecolor="#F2F2F7",
                edgecolor="#D2D2D7",
                linewidth=0.7,
            ),
        )
    else:
        ax.text(
            0.5,
            0.5,
            f"已完成文件结构剖析\n代表文件: {rep_file_name}",
            ha="center",
            va="center",
            fontsize=11,
            color="#1D1D1F",
        )
        ax.set_axis_off()

    if len(axes) == 2 and has_secondary and secondary_series is not None:
        ax2 = axes[1]
        ax2.set_facecolor("#FFFFFF")
        for spine in ("top", "right"):
            ax2.spines[spine].set_visible(False)
        for spine in ("left", "bottom"):
            ax2.spines[spine].set_color("#D2D2D7")
        y2 = secondary_series[:2500]
        ax2.plot(np.arange(y2.size), y2, color="#FF9500", linewidth=1.2)
        ax2.set_title(
            secondary_title or (secondary_label or "Secondary Waveform"),
            fontsize=11,
            fontweight="bold",
            color="#1D1D1F",
            pad=10,
        )
        ax2.set_xlabel("Sample Index", fontsize=9, color="#6E6E73")
        ax2.set_ylabel(secondary_label or "Value", fontsize=9, color="#6E6E73")
        ax2.tick_params(colors="#6E6E73", labelsize=8.5)
        ax2.grid(True, linestyle="--", linewidth=0.6, color="#E5E5EA", alpha=0.9)
    elif len(axes) == 2 and has_fft and series is not None and series.size >= 64:
        ax2 = axes[1]
        ax2.set_facecolor("#FFFFFF")
        for spine in ("top", "right"):
            ax2.spines[spine].set_visible(False)
        for spine in ("left", "bottom"):
            ax2.spines[spine].set_color("#D2D2D7")
        sig = series[:2048] - np.mean(series[:2048])
        fft_mag = np.abs(np.fft.rfft(sig)) / sig.size
        freqs = np.arange(fft_mag.size)
        ax2.plot(freqs, fft_mag, color="#5856D6", linewidth=1.1)
        ax2.set_title("FFT 频谱预览 (归一化索引)", fontsize=11, fontweight="bold", color="#1D1D1F", pad=10)
        ax2.set_xlabel("Frequency Bin", fontsize=9, color="#6E6E73")
        ax2.set_ylabel("Amplitude", fontsize=9, color="#6E6E73")
        ax2.tick_params(colors="#6E6E73", labelsize=8.5)
        ax2.grid(True, linestyle="--", linewidth=0.6, color="#E5E5EA", alpha=0.9)

    fig.tight_layout()
    fig.savefig(out_file, facecolor=fig.get_facecolor())
    plt.close(fig)
    return f"/previews/{slug}.png"


def profile_directory(
    sample_dir: Path,
    slug: str,
    dataset_name: str,
    domain: str,
    previews_dir: Path = PREVIEWS_DIR,
) -> dict[str, Any]:
    """
    Safely unpack any downloaded archives in sample_dir, compute file statistics,
    inspect a representative data file, and render a preview PNG.
    """
    if not sample_dir.exists():
        return {"ok": False, "error": f"样本目录不存在: {sample_dir}"}

    extract_meta: list[dict[str, Any]] = []
    for zp in sorted(sample_dir.glob("*.zip")):
        unpack_dir = sample_dir / f"unpacked_{zp.stem}"
        if not unpack_dir.exists():
            meta = safe_extract_zip(zp, unpack_dir)
            extract_meta.append({"archive": zp.name, **meta})

    all_files = [
        p for p in sample_dir.rglob("*")
        if p.is_file() and p.name not in _IGNORED_NAMES and not p.name.startswith(".")
    ]
    ext_counter = Counter(p.suffix.lower() or "(no_ext)" for p in all_files)
    total_bytes = sum(p.stat().st_size for p in all_files)

    # Pick representative data file (prefer actual data extensions, exclude tiny README/description/license/requirements)
    _doc_stems = {
        "readme",
        "license",
        "description",
        "discription",
        "changelog",
        "notes",
        "features",
        "feature_list",
        "metadata",
        "requirements",
        "citation",
        "authors",
        "contributors",
        "todo",
        "install",
        "copying",
        "notice",
        "version",
        "manifest",
        "labels",
        "references",
    }
    data_candidates = [
        p for p in all_files
        if p.suffix.lower() in _DATA_EXTENSIONS
        and p.stat().st_size > 128
        and not (p.suffix.lower() == ".txt" and any(ds in p.stem.lower() for ds in _doc_stems))
    ]
    data_candidates.sort(
        key=lambda p: (
            0 if p.suffix.lower() in (".csv", ".mat", ".h5", ".hdf5", ".pkl") else 1 if p.suffix.lower() == ".xlsx" else 2,
            0 if "train" in p.name.lower() or "fd001" in p.name.lower() else 1,
            abs(p.stat().st_size - 500_000),
        )
    )

    if not data_candidates:
        # Repo might contain only code/READMEs (e.g. pointer-only GitHub repos)
        return {
            "ok": False,
            "error": (
                f"已下载并解包 {len(all_files)} 个文件（扩展名分布: {dict(ext_counter)}），"
                "但未发现可直接剖析的原始数据文件（.csv/.txt/.mat/.h5/.xlsx/.pkl），可能仅为说明文档或外部网盘引导仓库。"
            ),
            "profile": {
                "total_files": len(all_files),
                "extensions": dict(ext_counter),
                "downloaded_mb": round(total_bytes / 1048576, 2),
                "extract_meta": extract_meta,
            },
        }

    rep: Path | None = None
    sample_summary: dict[str, Any] = {}
    series: np.ndarray | None = None
    series_label = ""
    secondary_series: np.ndarray | None = None
    secondary_label = ""
    secondary_title = ""
    x_label = "Sample Index"

    for cand in data_candidates[:12]:
        ext = cand.suffix.lower()
        cand_summary: dict[str, Any] = {}
        cand_series: np.ndarray | None = None
        cand_label = ""
        cand_sec_series: np.ndarray | None = None
        cand_sec_label = ""
        cand_sec_title = ""
        cand_xlabel = "Sample Index"

        if ext in (".csv", ".txt", ".tsv", ".dat"):
            cand_summary, cand_series, cand_label = _profile_delimited(cand)
        elif ext == ".mat":
            cand_summary, cand_series, cand_label = _profile_mat(cand)
        elif ext in (".h5", ".hdf5"):
            cand_summary, cand_series, cand_label = _profile_h5(cand)
        elif ext == ".xlsx":
            cand_summary, cand_series, cand_label = _profile_xlsx_data(cand)
        elif ext == ".pkl":
            (
                cand_summary,
                cand_series,
                cand_label,
                cand_sec_series,
                cand_sec_label,
                cand_sec_title,
                cand_xlabel,
            ) = _profile_pkl(cand)

        if cand_series is not None and cand_series.size >= 2:
            rep = cand
            sample_summary = cand_summary
            series = cand_series
            series_label = cand_label
            secondary_series = cand_sec_series
            secondary_label = cand_sec_label
            secondary_title = cand_sec_title
            x_label = cand_xlabel
            break

    if rep is None or series is None or series.size < 2:
        return {
            "ok": False,
            "error": (
                f"已扫描 {len(data_candidates)} 个候选文件（扩展名分布: {dict(ext_counter)}），"
                "但未能从中提取出可绘制的物理数值波形序列。"
            ),
            "profile": {
                "total_files": len(all_files),
                "extensions": dict(ext_counter),
                "downloaded_mb": round(total_bytes / 1048576, 2),
                "extract_meta": extract_meta,
            },
        }

    preview_url = render_preview_chart(
        slug=slug,
        dataset_name=dataset_name,
        domain=domain,
        rep_file_name=rep.name,
        series=series,
        series_label=series_label,
        previews_dir=previews_dir,
        x_label=x_label,
        secondary_series=secondary_series,
        secondary_label=secondary_label,
        secondary_title=secondary_title,
    )

    profile = {
        "total_files": len(all_files),
        "extensions": dict(ext_counter),
        "downloaded_mb": round(total_bytes / 1048576, 2),
        "representative_file": str(rep.relative_to(sample_dir)),
        "sample_columns": sample_summary.get("columns", []),
        "mat_variables": sample_summary.get("variables", sample_summary.get("datasets", [])),
        "sample_summary": sample_summary,
        "extract_meta": extract_meta,
    }
    return {
        "ok": True,
        "profile": profile,
        "preview_image_path": preview_url,
    }
