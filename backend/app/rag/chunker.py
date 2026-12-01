import re
from typing import List

from ..config import settings
from ..utils import clean_text


def _split_long_paragraph(text: str, size: int) -> List[str]:
    """把超长段落按句号切分，仍超长则按字符硬切。"""
    text = text.strip()
    if len(text) <= size:
        return [text]
    sentences = re.split(r"(?<=[。！？；!?;\n])", text)
    pieces: List[str] = []
    buf = ""
    for sentence in sentences:
        sentence = sentence.strip()
        if not sentence:
            continue
        if len(sentence) > size:
            if buf:
                pieces.append(buf)
                buf = ""
            for i in range(0, len(sentence), size):
                pieces.append(sentence[i : i + size])
        elif len(buf) + len(sentence) <= size:
            buf += sentence
        else:
            if buf:
                pieces.append(buf)
            buf = sentence
    if buf:
        pieces.append(buf)
    return [p for p in pieces if p.strip()]


def chunk_pages(pages: List[dict], size: int = None, overlap: int = None) -> List[dict]:
    """按页组织段落，滑动窗口合并为语义块，保留页码与重叠上下文。"""
    size = size or settings.chunk_size
    overlap = overlap if overlap is not None else settings.chunk_overlap

    blocks = []
    for page in pages:
        page_no = page.get("page")
        text = clean_text(page.get("text") or "")
        for paragraph in re.split(r"\n\s*\n|\r\n\s*\r\n", text):
            paragraph = clean_text(paragraph)
            if not paragraph:
                continue
            for piece in _split_long_paragraph(paragraph, size):
                blocks.append((page_no, piece))

    chunks: List[dict] = []
    current: List[tuple] = []
    cur_len = 0

    def flush():
        nonlocal current, cur_len
        if not current:
            return
        content = "\n".join(piece for _, piece in current).strip()
        if len(content) >= 30:
            chunks.append({"page": current[0][0], "content": content})
        # 保留尾部 overlap 字符作为下一块的重叠上下文
        tail: List[tuple] = []
        tail_len = 0
        for page_no, piece in reversed(current):
            if tail_len >= overlap:
                break
            tail.insert(0, (page_no, piece))
            tail_len += len(piece)
        if tail_len < overlap and len(current) > 1:
            pass
        current = tail if len(content) >= 30 else []
        cur_len = sum(len(p) for _, p in current)

    for page_no, piece in blocks:
        if cur_len + len(piece) + 1 > size and current:
            flush()
        current.append((page_no, piece))
        cur_len += len(piece) + 1

    if current:
        content = "\n".join(piece for _, piece in current).strip()
        if len(content) >= 30:
            chunks.append({"page": current[0][0], "content": content})

    # 去掉因重叠导致的重复块
    deduped = []
    seen = set()
    for chunk in chunks:
        key = chunk["content"][:80]
        if key in seen:
            continue
        seen.add(key)
        deduped.append(chunk)
    return deduped
