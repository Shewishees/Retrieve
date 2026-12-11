"""Public dataset URL, platform API, HTML, and PDF metadata extractor."""

from __future__ import annotations

import io
import re
from typing import Any
from urllib.parse import urlparse

import httpx
from bs4 import BeautifulSoup
from pypdf import PdfReader

from app.services.analyzer import infer_platform

_HEADERS = {
    "User-Agent": "PHM-DataWiki/0.1 (+research dataset catalog)",
}


def _guess_domain_from_text(text: str) -> str:
    lower = text.lower()
    bat_hits = sum(lower.count(w) for w in ("battery", "lithium", "cell", "soh", "soc", "eis", "电池", "电芯", "磷酸铁锂", "18650", "21700"))
    brg_hits = sum(lower.count(w) for w in ("bearing", "inner race", "outer race", "roller", "pronostia", "cwru", "轴承", "滚动体", "保持架"))
    eng_hits = sum(lower.count(w) for w in ("turbofan", "turboshaft", "gas turbine", "engine", "c-mapss", "jet", "发动机", "涡扇", "涡轴", "燃气轮机"))
    best = max((bat_hits, "电池"), (eng_hits, "发动机"), (brg_hits, "轴承"), key=lambda x: x[0])
    return best[1] if best[0] > 0 else "通用PHM"


def _strip_html(html: str) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for tag in soup(["script", "style", "noscript"]):
        tag.decompose()
    return re.sub(r"\s+", " ", soup.get_text(" ", strip=True)).strip()


def fetch_url_metadata(url: str, timeout: float = 25.0) -> dict[str, Any]:
    """
    Fetch public dataset page or platform API metadata for GitHub, Zenodo,
    Mendeley, Figshare, HuggingFace, ArXiv, UCI, or generic web pages.
    """
    parsed = urlparse(url)
    host = parsed.netloc.lower()
    platform = infer_platform(url)

    with httpx.Client(headers=_HEADERS, follow_redirects=True, timeout=timeout) as client:
        # 1. GitHub repo API
        m_gh = re.match(r"^/([^/]+)/([^/]+?)(?:\.git)?(?:/.*)?$", parsed.path)
        if "github.com" in host and m_gh:
            owner, repo = m_gh.group(1), m_gh.group(2)
            r = client.get(f"https://api.github.com/repos/{owner}/{repo}")
            if r.status_code == 200:
                meta = r.json()
                readme_text = ""
                rr = client.get(f"https://api.github.com/repos/{owner}/{repo}/readme")
                if rr.status_code == 200 and rr.json().get("download_url"):
                    r_raw = client.get(rr.json()["download_url"])
                    if r_raw.status_code == 200:
                        readme_text = r_raw.text[:6000]
                size_kb = meta.get("size")
                size_raw = f"GitHub 仓库约 {size_kb / 1024:.2f} MB" if isinstance(size_kb, (int, float)) else ""
                topics = " ".join(meta.get("topics") or [])
                summary = (meta.get("description") or "").strip() or readme_text[:300]
                full_text = f"{meta.get('full_name', '')} {topics} {summary}\n{readme_text}"
                return {
                    "title": meta.get("name") or repo,
                    "summary": summary,
                    "extra_text": full_text,
                    "size_raw": size_raw,
                    "domain_guess": _guess_domain_from_text(full_text),
                    "platform": platform,
                }

        # 2. Zenodo / Zenodo Sandbox
        m_zen = re.search(r"(sandbox\.zenodo\.org|zenodo\.org)/(?:records?|doi/10\.5281/zenodo\.)/?(\d+)", url, re.IGNORECASE)
        if m_zen:
            z_host, rec_id = m_zen.group(1).lower(), m_zen.group(2)
            r = client.get(f"https://{z_host}/api/records/{rec_id}")
            if r.status_code == 200:
                data = r.json()
                md = data.get("metadata") or {}
                title = md.get("title") or f"Zenodo {rec_id}"
                desc = _strip_html(md.get("description") or "")
                files = data.get("files") or []
                total_bytes = sum(int(f.get("size") or 0) for f in files)
                size_raw = (
                    f"{total_bytes / 1000**3:.2f} GB" if total_bytes >= 1000**3
                    else f"{total_bytes / 1000**2:.2f} MB" if total_bytes > 0 else ""
                )
                kws = " ".join(md.get("keywords") or [])
                file_names = ", ".join(f.get("key", "") for f in files[:15])
                full_text = f"{title}\n{kws}\n{desc}\nFiles: {file_names}"
                return {
                    "title": title,
                    "summary": desc[:400],
                    "extra_text": full_text,
                    "size_raw": size_raw,
                    "domain_guess": _guess_domain_from_text(full_text),
                    "platform": platform,
                }

        # 3. Mendeley Data public API
        m_men = re.search(r"data\.mendeley\.com/datasets/([a-z0-9]+)(?:/(\d+))?", url, re.IGNORECASE)
        if m_men:
            ds_id, ver = m_men.group(1), m_men.group(2) or "1"
            r = client.get(f"https://data.mendeley.com/public-api/datasets/{ds_id}?version={ver}")
            if r.status_code == 200:
                data = r.json()
                title = data.get("name") or f"Mendeley {ds_id}"
                desc = _strip_html(data.get("description") or "")
                full_text = f"{title}\n{desc}"
                return {
                    "title": title,
                    "summary": desc[:400],
                    "extra_text": full_text,
                    "size_raw": "",
                    "domain_guess": _guess_domain_from_text(full_text),
                    "platform": platform,
                }

        # 4. Figshare API
        m_fig = re.search(r"figshare\.com.*?(\d{6,})", url)
        if "figshare.com" in host and m_fig:
            art_id = m_fig.group(1)
            r = client.get(f"https://api.figshare.com/v2/articles/{art_id}")
            if r.status_code == 200:
                data = r.json()
                title = data.get("title") or f"Figshare {art_id}"
                desc = _strip_html(data.get("description") or "")
                size_b = int(data.get("size") or 0)
                size_raw = f"{size_b / 1000**2:.2f} MB" if size_b > 0 else ""
                full_text = f"{title}\n{desc}"
                return {
                    "title": title,
                    "summary": desc[:400],
                    "extra_text": full_text,
                    "size_raw": size_raw,
                    "domain_guess": _guess_domain_from_text(full_text),
                    "platform": platform,
                }

        # 5. HuggingFace Datasets API
        m_hf = re.search(r"huggingface\.co/datasets/([^/?#]+(?:/[^/?#]+)?)", url)
        if "huggingface.co" in host and m_hf:
            repo_id = m_hf.group(1)
            r = client.get(f"https://huggingface.co/api/datasets/{repo_id}")
            if r.status_code == 200:
                data = r.json()
                desc = data.get("description") or ""
                tags = " ".join(data.get("tags") or [])
                full_text = f"{repo_id}\n{tags}\n{desc}"
                return {
                    "title": repo_id,
                    "summary": desc[:400],
                    "extra_text": full_text,
                    "size_raw": "",
                    "domain_guess": _guess_domain_from_text(full_text),
                    "platform": platform,
                }

        # 6. Generic HTML / ArXiv page fallback
        resp = client.get(url)
        resp.raise_for_status()
        soup = BeautifulSoup(resp.text, "html.parser")
        title = (soup.title.string.strip() if soup.title and soup.title.string else "") or url
        meta_desc = ""
        for attr in ({"name": "description"}, {"property": "og:description"}, {"name": "citation_title"}):
            tag = soup.find("meta", attrs=attr)
            if tag and tag.get("content"):
                meta_desc = tag["content"].strip()
                break
        for bad in soup(["script", "style", "noscript"]):
            bad.decompose()
        body_text = re.sub(r"\s+", " ", soup.get_text(" ", strip=True))[:6000]
        summary = meta_desc or body_text[:350]
        return {
            "title": title[:160],
            "summary": summary,
            "extra_text": f"{title}\n{meta_desc}\n{body_text}",
            "size_raw": "",
            "domain_guess": _guess_domain_from_text(f"{title} {body_text}"),
            "platform": platform,
        }


def extract_document_text(content: bytes, filename: str) -> tuple[str, str]:
    """Extract readable text from an uploaded PDF, Markdown, or TXT document."""
    low = filename.lower()
    if low.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        pages_text: list[str] = []
        for page in reader.pages[:12]:
            txt = page.extract_text() or ""
            if txt.strip():
                pages_text.append(txt.strip())
        joined = "\n\n".join(pages_text)
        first_line = next((ln.strip() for ln in joined.splitlines() if len(ln.strip()) > 4), filename)
        return first_line[:160], joined[:12000]

    text = content.decode("utf-8-sig", errors="replace")
    first_line = next((ln.lstrip("# ").strip() for ln in text.splitlines() if ln.strip()), filename)
    return first_line[:160], text[:12000]
