import hashlib
import math
import re
from collections import Counter
from typing import List

import numpy as np

from ..config import settings

CJK = r"\u4e00-\u9fa5"
STOP_CHARS = set("的了是在和与及或中为对可以等这那有为而就都也很将会把被从到对于之其该及并且但但如果因为所以")

_LATIN_RE = re.compile(r"[a-zA-Z][a-zA-Z0-9_\-\.]{1,24}")
_CJK_RE = re.compile(f"[{CJK}]+")


def tokenize(text: str) -> List[str]:
    """中英文混合分词：中文二元组 + 英文/数字词组，无需下载分词模型。"""
    if not text:
        return []
    text = text.lower()
    tokens: List[str] = []
    for word in _LATIN_RE.findall(text):
        if len(word) >= 2:
            tokens.append(word)
    for span in _CJK_RE.findall(text):
        if len(span) == 1:
            tokens.append(span)
            continue
        for i in range(len(span) - 1):
            bigram = span[i : i + 2]
            if bigram[0] in STOP_CHARS and bigram[1] in STOP_CHARS:
                continue
            tokens.append(bigram)
    return tokens


def embed_text(text: str, dim: int = None) -> np.ndarray:
    """哈希向量化：把词元映射到固定维度并做 L2 归一化。"""
    dim = dim or settings.embedding_dim
    vec = np.zeros(dim, dtype=np.float32)
    counts = Counter(tokenize(text))
    if not counts:
        return vec
    for token, count in counts.items():
        digest = hashlib.md5(token.encode("utf-8")).digest()
        index = int.from_bytes(digest[:4], "little") % dim
        sign = 1.0 if digest[4] % 2 == 0 else -1.0
        vec[index] += sign * (1.0 + math.log(count))
    norm = float(np.linalg.norm(vec))
    if norm > 0:
        vec /= norm
    return vec


def vector_to_bytes(vec: np.ndarray) -> bytes:
    return np.asarray(vec, dtype=np.float32).tobytes()


def bytes_to_vector(blob: bytes, dim: int = None) -> np.ndarray:
    dim = dim or settings.embedding_dim
    arr = np.frombuffer(blob, dtype=np.float32)
    if arr.shape[0] != dim:
        return np.zeros(dim, dtype=np.float32)
    return arr
