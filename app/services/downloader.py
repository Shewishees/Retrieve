"""Safe streaming downloader with platform adapters and strict byte caps."""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path
from typing import Any
from urllib.parse import unquote, urljoin, urlparse

import httpx
from bs4 import BeautifulSoup

from app.config import MAX_SINGLE_FILE_BYTES, MAX_TOTAL_DOWNLOAD_BYTES, SAMPLES_DIR

_HEADERS = {
    "User-Agent": "PHM-DataWiki/0.1 (+research dataset catalog; contact local-admin)",
}

_DATA_FILE_EXTS = (".zip", ".csv", ".txt", ".mat", ".h5", ".hdf5", ".xlsx", ".tsv", ".dat", ".pkl")
_NON_DATA_ARCHIVE_HINTS = (
    "readme",
    "label",
    "meta",
    "license",
    "doc",
    "manual",
    "script",
    "code",
    "supplement",
    "figure",
    "paper",
)


def _safe_filename(name: str) -> str:
    clean = unquote(name).split("?")[0].split("/")[-1]
    clean = re.sub(r"[^A-Za-z0-9._\-+]+", "_", clean).strip("._")
    return clean or "sample.bin"


def _current_samples_bytes(root: Path) -> int:
    if not root.exists():
        return 0
    return sum(p.stat().st_size for p in root.rglob("*") if p.is_file())


def stream_download_file(
    url: str,
    dest_dir: Path,
    filename: str | None = None,
    max_single_bytes: int = MAX_SINGLE_FILE_BYTES,
    max_total_bytes: int = MAX_TOTAL_DOWNLOAD_BYTES,
    samples_root: Path = SAMPLES_DIR,
    timeout: float = 60.0,
) -> dict[str, Any]:
    """
    Stream download a single file with pre-flight Content-Length check,
    live streaming byte-cap enforcement, and total cache budget enforcement.
    """
    dest_dir.mkdir(parents=True, exist_ok=True)
    fname = _safe_filename(filename or urlparse(url).path or "download.bin")
    target = dest_dir / fname
    tmp_target = dest_dir / f".{fname}.part"

    existing_total = _current_samples_bytes(samples_root)
    if existing_total >= max_total_bytes:
        return {
            "ok": False,
            "error": f"总样本缓存已达上限 ({existing_total / 1048576:.1f} MB >= {max_total_bytes / 1048576:.1f} MB)，已拒绝下载。",
        }

    sha = hashlib.sha256()
    downloaded = 0
    try:
        with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
            with client.stream("GET", url) as resp:
                if resp.status_code >= 400:
                    return {"ok": False, "error": f"HTTP {resp.status_code} ({url})"}

                # Check Content-Disposition for better filename
                cd = resp.headers.get("content-disposition", "")
                m_fn = re.search(r'filename\*?=(?:UTF-8\'\')?"?([^";\r\n]+)"?', cd, re.IGNORECASE)
                if m_fn and not filename:
                    fname = _safe_filename(m_fn.group(1))
                    target = dest_dir / fname
                    tmp_target = dest_dir / f".{fname}.part"

                cl_raw = resp.headers.get("content-length")
                if cl_raw and cl_raw.isdigit():
                    cl = int(cl_raw)
                    if cl > max_single_bytes:
                        return {
                            "ok": False,
                            "error": f"文件大小 {cl / 1048576:.1f} MB 超过单文件上限 {max_single_bytes / 1048576:.1f} MB。",
                        }
                    if existing_total + cl > max_total_bytes:
                        return {
                            "ok": False,
                            "error": f"加上该文件 ({cl / 1048576:.1f} MB) 将超过总下载上限 {max_total_bytes / 1048576:.1f} MB。",
                        }

                # Guard against HTML error/login pages masquerading as zip/mat
                ct = (resp.headers.get("content-type") or "").lower()
                if "text/html" in ct and target.suffix.lower() in (".zip", ".mat", ".h5", ".xlsx"):
                    return {
                        "ok": False,
                        "error": f"目标返回了 HTML 页面而非二进制数据（可能需要浏览器 JS 渲染或登录验证）: {url}",
                    }

                with open(tmp_target, "wb") as fout:
                    for chunk in resp.iter_bytes(chunk_size=131072):
                        downloaded += len(chunk)
                        if downloaded > max_single_bytes:
                            raise ValueError(
                                f"流式下载超过单文件上限 {max_single_bytes / 1048576:.1f} MB，已中止。"
                            )
                        if existing_total + downloaded > max_total_bytes:
                            raise ValueError(
                                f"流式下载超过总缓存上限 {max_total_bytes / 1048576:.1f} MB，已中止。"
                            )
                        fout.write(chunk)
                        sha.update(chunk)

        if target.exists():
            target.unlink()
        tmp_target.rename(target)
        return {
            "ok": True,
            "file_path": str(target),
            "filename": target.name,
            "bytes": downloaded,
            "sha256": sha.hexdigest(),
            "url": url,
        }
    except Exception as exc:
        if tmp_target.exists():
            tmp_target.unlink(missing_ok=True)
        return {"ok": False, "error": f"下载失败 ({type(exc).__name__}: {exc})"}


def _resolve_calce_lightweight(url: str, timeout: float = 25.0) -> list[dict[str, Any]]:
    """Locate a small single-cell ZIP from UMD CALCE battery archive pages."""
    with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
        resp = client.get(url)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        candidates: list[str] = []
        subpages: list[str] = []
        for a in soup.find_all("a", href=True):
            href = urljoin(str(resp.url), a["href"])
            low = href.lower()
            if low.endswith(".zip"):
                candidates.append(href)
            elif "cs2" in low or "cx2" in low or "calce" in low and low.endswith((".htm", ".html", "/")):
                subpages.append(href)
        for sp in subpages[:4]:
            if candidates:
                break
            try:
                r2 = client.get(sp)
                if r2.status_code == 200:
                    s2 = BeautifulSoup(r2.text, "html.parser")
                    for a in s2.find_all("a", href=True):
                        h2 = urljoin(str(r2.url), a["href"])
                        if h2.lower().endswith(".zip"):
                            candidates.append(h2)
            except Exception:
                continue
        # Prefer CS2_35 / CS2_33 single-cell lightweight zips
        candidates.sort(key=lambda u: (0 if "cs2_35" in u.lower() or "cs2_3" in u.lower() else 1, len(u)))
        return [{"url": u, "filename": _safe_filename(u)} for u in candidates[:3]]


def _resolve_uci_lightweight(url: str, timeout: float = 25.0) -> list[dict[str, Any]]:
    """Resolve UCI ML Repository static public zip download URL."""
    m = re.search(r"/dataset/(\d+)/", url)
    candidates: list[dict[str, Any]] = []
    try:
        with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
            resp = client.get(url)
            if resp.status_code == 200:
                soup = BeautifulSoup(resp.text, "html.parser")
                for a in soup.find_all("a", href=True):
                    href = urljoin(str(resp.url), a["href"])
                    if "/static/public/" in href and href.lower().endswith(".zip"):
                        candidates.append({"url": href, "filename": _safe_filename(href)})
    except Exception:
        pass
    if m and not candidates:
        ds_id = m.group(1)
        candidates.append(
            {
                "url": f"https://archive.ics.uci.edu/static/public/{ds_id}/data.zip",
                "filename": f"uci_{ds_id}.zip",
            }
        )
    return candidates


def _resolve_figshare_files(url: str, max_single_bytes: int, timeout: float = 25.0) -> tuple[list[dict[str, Any]], str]:
    """Resolve files from Figshare article API (supports doi.org/10.6084/m9.figshare.<id>)."""
    m = re.search(r"figshare\.(?:com/articles/[^/]+/|com/ndownloader/articles/|)(\d{6,})", url, re.IGNORECASE)
    if not m:
        m = re.search(r"m9\.figshare\.(\d+)", url, re.IGNORECASE)
    if not m:
        return [], "无法解析 Figshare article ID"
    art_id = m.group(1)
    with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
        resp = client.get(f"https://api.figshare.com/v2/articles/{art_id}")
        if resp.status_code >= 400:
            return [], f"Figshare API 返回 HTTP {resp.status_code}"
        files = resp.json().get("files") or []
        eligible = []
        for f in files:
            size = int(f.get("size") or 0)
            fname = f.get("name") or "figshare_file"
            dl = f.get("download_url")
            if not dl or (size > 0 and size > max_single_bytes):
                continue
            ext_rank = 0 if fname.lower().endswith(_DATA_FILE_EXTS) else 1
            stem_lower = Path(fname).stem.lower()
            doc_penalty = 1 if any(h in stem_lower for h in _NON_DATA_ARCHIVE_HINTS) else 0
            eligible.append((doc_penalty, ext_rank, 0 if size >= 2048 else 1, size, {"url": dl, "filename": _safe_filename(fname), "size": size}))
        eligible.sort(key=lambda x: (x[0], x[1], x[2], x[3]))
        if not eligible:
            return [], f"Figshare article {art_id} 无低于 {max_single_bytes / 1048576:.0f} MB 的可下载文件。"
        return [x[4] for x in eligible[:3]], ""


def _resolve_cwru_files(url: str, timeout: float = 25.0) -> list[dict[str, Any]]:
    """Resolve representative .mat data files from CWRU Bearing Data Center pages."""
    candidates: list[str] = []
    with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
        resp = client.get(url)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        subpages: list[str] = []
        for a in soup.find_all("a", href=True):
            href = urljoin(str(resp.url), a["href"])
            low = href.lower()
            if low.endswith(".mat"):
                candidates.append(href)
            elif "bearingdatacenter" in low and any(k in low for k in ("12k", "48k", "normal", "fault")):
                if href not in subpages:
                    subpages.append(href)
        for sp in subpages[:3]:
            if candidates:
                break
            try:
                r2 = client.get(sp)
                if r2.status_code == 200:
                    s2 = BeautifulSoup(r2.text, "html.parser")
                    for a in s2.find_all("a", href=True):
                        h2 = urljoin(str(r2.url), a["href"])
                        if h2.lower().endswith(".mat"):
                            candidates.append(h2)
            except Exception:
                continue
    return [{"url": u, "filename": _safe_filename(u)} for u in candidates[:2]]


def _resolve_github_archive(url: str, timeout: float = 25.0) -> list[dict[str, Any]]:
    """Resolve GitHub repo archive ZIP via API (or HEAD fallback)."""
    m = re.search(r"github\.com/([^/]+)/([^/?#]+)", url, re.IGNORECASE)
    if not m:
        return []
    owner, repo = m.group(1), m.group(2).removesuffix(".git")
    branch = "main"
    try:
        with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
            r = client.get(f"https://api.github.com/repos/{owner}/{repo}")
            if r.status_code == 200:
                branch = r.json().get("default_branch") or "main"
    except Exception:
        pass
    return [
        {
            "url": f"https://codeload.github.com/{owner}/{repo}/zip/refs/heads/{branch}",
            "filename": f"{repo}-{branch}.zip",
        },
        {
            "url": f"https://codeload.github.com/{owner}/{repo}/zip/refs/heads/master",
            "filename": f"{repo}-master.zip",
        },
    ]


def _resolve_zenodo_files(url: str, max_single_bytes: int, timeout: float = 25.0) -> tuple[list[dict[str, Any]], str]:
    """Resolve lightweight data files from Zenodo / Zenodo Sandbox REST API."""
    m = re.search(r"(sandbox\.zenodo\.org|zenodo\.org)/(?:records?|doi/10\.5281/zenodo\.)/?(\d+)", url, re.IGNORECASE)
    if not m:
        return [], "无法解析 Zenodo record ID"
    host = m.group(1).lower()
    rec_id = m.group(2)
    api_url = f"https://{host}/api/records/{rec_id}"
    with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
        resp = client.get(api_url)
        if resp.status_code >= 400:
            return [], f"Zenodo API 返回 HTTP {resp.status_code}"
        files = resp.json().get("files") or []
        eligible = []
        for f in files:
            size = int(f.get("size") or 0)
            key = f.get("key") or ""
            dl = (f.get("links") or {}).get("self") or (f.get("links") or {}).get("download")
            if not dl or size <= 0 or size > max_single_bytes:
                continue
            ext_rank = 0 if key.lower().endswith((".csv", ".mat", ".h5", ".txt", ".zip", ".xlsx", ".pkl")) else 1
            stem_lower = Path(key).stem.lower()
            doc_penalty = 1 if any(h in stem_lower for h in _NON_DATA_ARCHIVE_HINTS) else 0
            eligible.append((doc_penalty, ext_rank, 0 if size >= 2048 else 1, size, {"url": dl, "filename": _safe_filename(key), "size": size}))
        eligible.sort(key=lambda x: (x[0], x[1], x[2], x[3]))
        if not eligible:
            return [], f"Zenodo record {rec_id} 中所有文件均超过单文件上限 {max_single_bytes / 1048576:.0f} MB 或无可用直链。"
        return [x[4] for x in eligible[:3]], ""


def _resolve_mendeley_files(url: str, max_single_bytes: int, timeout: float = 25.0) -> tuple[list[dict[str, Any]], str]:
    """Resolve files via Mendeley Data public API (ignores non-data images, checks subfolders)."""
    m = re.search(r"data\.mendeley\.com/datasets/([a-z0-9]+)(?:/(\d+))?", url, re.IGNORECASE)
    if not m:
        return [], "无法解析 Mendeley dataset ID"
    ds_id = m.group(1)
    ver = m.group(2) or "1"
    eligible: list[tuple[int, int, dict[str, Any]]] = []

    def _scan_folder(client: httpx.Client, folder_id: str, depth: int) -> str:
        api_url = f"https://data.mendeley.com/public-api/datasets/{ds_id}/files?folder_id={folder_id}&version={ver}"
        resp = client.get(api_url)
        if resp.status_code >= 400:
            return f"Mendeley API 返回 HTTP {resp.status_code}（可能存在平台限流或反爬拦截）"
        data = resp.json()
        items = data if isinstance(data, list) else data.get("results") or []
        subfolders: list[str] = []
        for f in items:
            if f.get("is_folder") or f.get("type") == "folder":
                fid = f.get("id")
                if fid:
                    subfolders.append(str(fid))
                continue
            size = int(f.get("size") or 0)
            fname = f.get("filename") or "mendeley_file"
            low_name = fname.lower()
            if not low_name.endswith(_DATA_FILE_EXTS):
                continue
            dl = (f.get("content_details") or {}).get("download_url") or f.get("download_url")
            if not dl or (size > 0 and size > max_single_bytes):
                continue
            ext_rank = 0 if low_name.endswith((".mat", ".csv", ".xlsx", ".h5", ".txt")) else 1
            eligible.append((ext_rank, size, {"url": dl, "filename": _safe_filename(fname), "size": size}))
        if not eligible and depth < 1:
            for sf in subfolders[:3]:
                _scan_folder(client, sf, depth + 1)
        return ""

    with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
        err = _scan_folder(client, "root", 0)
        if err and not eligible:
            return [], err
        eligible.sort(key=lambda x: (x[0], 0 if x[1] >= 2048 else 1, x[1]))
        if not eligible:
            return [], (
                f"Mendeley 公开 API 仅返回根目录文件（dataset {ds_id} 的子目录或 .rar 压缩包"
                "需在原网页手动下载后，通过详情页「上传本地样本剖析」导入）。"
            )
        return [x[2] for x in eligible[:2]], ""


def _resolve_targets_for_url(url: str, max_single_bytes: int) -> tuple[list[dict[str, Any]], str]:
    """Route a dataset URL to its platform adapter and return candidate download targets."""
    targets: list[dict[str, Any]] = []
    resolve_err = ""
    try:
        low = url.lower()
        if low.endswith(_DATA_FILE_EXTS):
            targets = [{"url": url, "filename": _safe_filename(url)}]
        elif "calce.umd.edu" in low:
            targets = _resolve_calce_lightweight(url)
            if not targets:
                resolve_err = "CALCE 页面未解析到 .zip 单体数据包链接。"
        elif "case.edu" in low:
            targets = _resolve_cwru_files(url)
            if not targets:
                resolve_err = "CWRU 页面未解析到 .mat 数据文件链接。"
        elif "archive.ics.uci.edu" in low:
            targets = _resolve_uci_lightweight(url)
        elif "github.com" in low:
            targets = _resolve_github_archive(url)
        elif "zenodo.org" in low:
            targets, resolve_err = _resolve_zenodo_files(url, max_single_bytes)
        elif "figshare" in low:
            targets, resolve_err = _resolve_figshare_files(url, max_single_bytes)
        elif "data.mendeley.com" in low:
            targets, resolve_err = _resolve_mendeley_files(url, max_single_bytes)
        elif "ora.ox.ac.uk" in low:
            resolve_err = "Oxford ORA 页面依赖前端 JS 渲染，无法通过静态 HTTP 稳定获取直链。"
        else:
            resolve_err = f"暂不支持自动解析该页面下载直链（需人工查看原链接）：{url}"
    except Exception as exc:
        resolve_err = f"解析下载链接失败 ({type(exc).__name__}: {exc})"
    return targets, resolve_err


_README_LINK_PATTERNS = (
    re.compile(r"https?://(?:sandbox\.)?zenodo\.org/records?/\d+", re.IGNORECASE),
    re.compile(r"https?://doi\.org/10\.5281/zenodo\.\d+", re.IGNORECASE),
    re.compile(r"https?://[^\s)\]>\"']*figshare\.com/articles/[^\s)\]>\"']+", re.IGNORECASE),
    re.compile(r"https?://doi\.org/10\.6084/m9\.figshare\.\d+", re.IGNORECASE),
    re.compile(r"https?://data\.mendeley\.com/datasets/[a-zA-Z0-9]+(?:/\d+)?", re.IGNORECASE),
    re.compile(r"https?://archive\.ics\.uci\.edu/dataset/\d+[^\s)\]>\"']*", re.IGNORECASE),
    re.compile(r"https?://[^\s)\]>\"']*calce\.umd\.edu[^\s)\]>\"']*", re.IGNORECASE),
)


def extract_external_data_links_from_dir(sample_dir: Path) -> list[str]:
    """Scan README*.md files in sample_dir for supported external data hosting URLs."""
    if not sample_dir.exists():
        return []
    readme_files = [
        p
        for p in sample_dir.rglob("*")
        if p.is_file() and p.name.lower().startswith("readme") and p.suffix.lower() in (".md", ".txt", ".rst")
    ]
    readme_files.sort(key=lambda p: (len(p.relative_to(sample_dir).parts), p.name.lower()))

    seen: set[str] = set()
    urls: list[str] = []
    for rf in readme_files[:8]:
        try:
            text = rf.read_text(encoding="utf-8", errors="ignore")[:200_000]
        except Exception:
            continue
        matches: list[tuple[int, str]] = []
        for pat in _README_LINK_PATTERNS:
            for m in pat.finditer(text):
                raw_url = m.group(0).rstrip(".,;:")
                doi_m = re.match(r"https?://doi\.org/10\.5281/zenodo\.(\d+)", raw_url, re.IGNORECASE)
                if doi_m:
                    raw_url = f"https://zenodo.org/records/{doi_m.group(1)}"
                matches.append((m.start(), raw_url))
        matches.sort(key=lambda item: item[0])
        for _, u in matches:
            if u not in seen:
                seen.add(u)
                urls.append(u)
    return urls


def download_fallback_from_readme(
    sample_dir: Path,
    max_single_bytes: int = MAX_SINGLE_FILE_BYTES,
    max_total_bytes: int = MAX_TOTAL_DOWNLOAD_BYTES,
    samples_root: Path = SAMPLES_DIR,
) -> dict[str, Any]:
    """
    When a downloaded repository only contains code/docs (e.g. GitHub pointer repo),
    extract supported data links (Zenodo/Figshare/Mendeley/UCI/CALCE) from its README
    and download a lightweight representative data file.
    """
    ext_links = extract_external_data_links_from_dir(sample_dir)
    if not ext_links:
        return {"ok": False, "error": "README 中未发现支持自动解析的外部数据托管链接。", "files": [], "sample_dir": str(sample_dir)}

    errors: list[str] = []
    for ext_url in ext_links[:5]:
        targets, resolve_err = _resolve_targets_for_url(ext_url, max_single_bytes)
        if not targets:
            if resolve_err:
                errors.append(f"{ext_url}: {resolve_err}")
            continue
        for t in targets:
            fname = t.get("filename") or _safe_filename(t["url"])
            existing = sample_dir / fname
            if existing.exists() and existing.stat().st_size > 0:
                res = {
                    "ok": True,
                    "file_path": str(existing),
                    "filename": existing.name,
                    "bytes": existing.stat().st_size,
                    "url": t["url"],
                    "cached": True,
                }
            else:
                res = stream_download_file(
                    t["url"],
                    sample_dir,
                    filename=fname,
                    max_single_bytes=max_single_bytes,
                    max_total_bytes=max_total_bytes,
                    samples_root=samples_root,
                )
            if res.get("ok"):
                manifest_path = sample_dir / "manifest.json"
                manifest_data: dict[str, Any] = {"ok": True, "error": "", "files": []}
                if manifest_path.exists():
                    try:
                        manifest_data = json.loads(manifest_path.read_text(encoding="utf-8"))
                    except Exception:
                        pass
                files_list = list(manifest_data.get("files") or [])
                if not any(f.get("filename") == res["filename"] for f in files_list):
                    files_list.append(res)
                manifest_data["ok"] = True
                manifest_data["error"] = ""
                manifest_data["files"] = files_list
                manifest_data["fallback_source_url"] = ext_url
                manifest_path.write_text(
                    json.dumps(manifest_data, ensure_ascii=False, indent=2),
                    encoding="utf-8",
                )
                return {
                    "ok": True,
                    "source_url": ext_url,
                    "files": [res],
                    "sample_dir": str(sample_dir),
                }
            errors.append(res.get("error", "下载失败"))

    return {
        "ok": False,
        "error": "；".join(errors) if errors else "README 中的外部链接均未能下载到有效样本。",
        "files": [],
        "sample_dir": str(sample_dir),
    }


def download_dataset_sample(
    dataset: dict[str, Any],
    max_single_bytes: int = MAX_SINGLE_FILE_BYTES,
    max_total_bytes: int = MAX_TOTAL_DOWNLOAD_BYTES,
    samples_root: Path = SAMPLES_DIR,
    force: bool = False,
) -> dict[str, Any]:
    """
    Download a representative lightweight sample for a dataset into data/samples/<slug>/.
    Never silently masks failure; returns {ok, files, error, sample_dir}.
    """
    slug = dataset["slug"]
    sample_dir = samples_root / slug
    manifest_path = sample_dir / "manifest.json"

    if not force and manifest_path.exists():
        try:
            manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
            existing_files = [f for f in manifest.get("files", []) if Path(f["file_path"]).exists()]
            if manifest.get("ok") and existing_files:
                return {
                    "ok": True,
                    "cached": True,
                    "sample_dir": str(sample_dir),
                    "files": existing_files,
                    "error": "",
                }
        except Exception:
            pass

    links = [l["url"] for l in (dataset.get("links") or [])]
    if dataset.get("primary_url") and dataset["primary_url"] not in links:
        links.insert(0, dataset["primary_url"])
    if not links:
        return {"ok": False, "sample_dir": str(sample_dir), "files": [], "error": "该数据集缺少可用下载链接。"}

    primary_url = links[0]
    targets, resolve_err = _resolve_targets_for_url(primary_url, max_single_bytes)

    if not targets:
        err = resolve_err or f"未找到低于 {max_single_bytes / 1048576:.0f} MB 的可下载文件。"
        sample_dir.mkdir(parents=True, exist_ok=True)
        manifest_path.write_text(
            json.dumps({"ok": False, "error": err, "files": []}, ensure_ascii=False, indent=2),
            encoding="utf-8",
        )
        return {"ok": False, "sample_dir": str(sample_dir), "files": [], "error": err}

    downloaded_files: list[dict[str, Any]] = []
    errors: list[str] = []
    for t in targets:
        res = stream_download_file(
            t["url"],
            sample_dir,
            filename=t.get("filename"),
            max_single_bytes=max_single_bytes,
            max_total_bytes=max_total_bytes,
            samples_root=samples_root,
        )
        if res["ok"]:
            downloaded_files.append(res)
            break
        errors.append(res["error"])

    ok = len(downloaded_files) > 0
    err_msg = "" if ok else "；".join(errors)
    manifest_path.write_text(
        json.dumps(
            {"ok": ok, "error": err_msg, "files": downloaded_files},
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    return {
        "ok": ok,
        "cached": False,
        "sample_dir": str(sample_dir),
        "files": downloaded_files,
        "error": err_msg,
    }
