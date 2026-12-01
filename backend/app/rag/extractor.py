from pathlib import Path
from typing import List, Tuple


class ExtractError(Exception):
    pass


def extract_document(path: Path, ext: str) -> Tuple[List[dict], int]:
    """解析文档，返回 [{page, text}] 与页数。支持 PDF / TXT / Markdown。"""
    ext = ext.lower().lstrip(".")
    if ext == "pdf":
        return _extract_pdf(path)
    return _extract_text_file(path, ext)


def _extract_pdf(path: Path) -> Tuple[List[dict], int]:
    try:
        from pypdf import PdfReader
    except ImportError as exc:  # pragma: no cover
        raise ExtractError("缺少 pypdf 依赖，无法解析 PDF") from exc

    try:
        reader = PdfReader(str(path))
        if reader.is_encrypted:
            try:
                reader.decrypt("")
            except Exception as exc:
                raise ExtractError("PDF 已加密，无法读取") from exc
        pages = []
        for index, page in enumerate(reader.pages, start=1):
            try:
                text = page.extract_text() or ""
            except Exception:
                text = ""
            pages.append({"page": index, "text": text})
    except ExtractError:
        raise
    except Exception as exc:
        raise ExtractError(f"PDF 解析失败：{exc}") from exc

    total_chars = sum(len(p["text"].strip()) for p in pages)
    if total_chars < 20:
        raise ExtractError("未能从 PDF 中识别出文本，可能是扫描版图片 PDF，请先进行 OCR 处理")
    return pages, len(pages)


def _extract_text_file(path: Path, ext: str) -> Tuple[List[dict], int]:
    raw = path.read_bytes()
    text = ""
    for encoding in ("utf-8-sig", "utf-8", "gb18030"):
        try:
            text = raw.decode(encoding)
            break
        except UnicodeDecodeError:
            continue
    if not text.strip():
        raise ExtractError("文件内容为空或编码无法识别")
    return [{"page": None, "text": text}], 1
