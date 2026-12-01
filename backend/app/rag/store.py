import math
import threading
from collections import Counter
from typing import Dict, List, Optional

import numpy as np
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..config import settings
from ..models import Chunk, Document
from .embedder import bytes_to_vector, embed_text, tokenize, vector_to_bytes

_lock = threading.Lock()
_cache: Dict[int, tuple] = {}


class CourseIndex:
    """课程级内存索引：BM25 词法检索 + 哈希向量语义检索的混合召回。"""

    def __init__(self, chunks: List[dict], dim: int):
        self.chunks = chunks
        self.dim = dim
        self.n = len(chunks)
        self.vectors = np.zeros((self.n, dim), dtype=np.float32)
        self.doc_tokens: List[Counter] = []
        self.doc_len = np.zeros(self.n, dtype=np.float32)
        self.inverted: Dict[str, List[tuple]] = {}

        df: Counter = Counter()
        for i, chunk in enumerate(chunks):
            counts = Counter(tokenize(chunk["content"]))
            self.doc_tokens.append(counts)
            self.doc_len[i] = max(1, sum(counts.values()))
            for token, tf in counts.items():
                df[token] += 1
                self.inverted.setdefault(token, []).append((i, tf))
            vec = chunk.get("vector")
            if vec is None or vec.shape[0] != dim:
                vec = embed_text(chunk["content"], dim)
            self.vectors[i] = vec

        self.avgdl = float(self.doc_len.mean()) if self.n else 0.0
        self.idf = {
            token: math.log(1 + (self.n - freq + 0.5) / (freq + 0.5))
            for token, freq in df.items()
        }

    def search(
        self,
        query: str,
        top_k: int = 8,
        document_ids: Optional[List[int]] = None,
    ) -> List[dict]:
        if not self.n or not query.strip():
            return []
        q_counts = Counter(tokenize(query))
        if not q_counts:
            return []

        k1, b = 1.5, 0.75
        bm25 = np.zeros(self.n, dtype=np.float32)
        for token, qf in q_counts.items():
            postings = self.inverted.get(token)
            if not postings:
                continue
            idf = self.idf.get(token, 0.0)
            for doc_i, tf in postings:
                dl = self.doc_len[doc_i]
                denom = tf + k1 * (1 - b + b * dl / max(self.avgdl, 1e-6))
                bm25[doc_i] += idf * (tf * (k1 + 1) / denom) * (1 + math.log(qf))

        q_vec = embed_text(query, self.dim)
        cosine = self.vectors @ q_vec

        max_bm25 = float(bm25.max()) if self.n else 0.0
        bm25_norm = bm25 / max_bm25 if max_bm25 > 0 else bm25
        cosine = np.clip(cosine, 0, 1)
        hybrid = 0.62 * bm25_norm + 0.38 * cosine

        if document_ids:
            allowed = set(document_ids)
            for i, chunk in enumerate(self.chunks):
                if chunk["document_id"] not in allowed:
                    hybrid[i] = -1

        order = np.argsort(-hybrid)
        results = []
        for idx in order[: max(1, top_k)]:
            if hybrid[idx] < 0:
                continue
            if hybrid[idx] <= 0 and len(results) >= 3:
                continue
            chunk = self.chunks[int(idx)]
            results.append(
                {
                    "chunk_id": chunk["id"],
                    "document_id": chunk["document_id"],
                    "document": chunk["document"],
                    "page": chunk["page"],
                    "content": chunk["content"],
                    "score": round(float(hybrid[idx]), 4),
                    "bm25": round(float(bm25[idx]), 4),
                    "vector_score": round(float(cosine[idx]), 4),
                }
            )
        return results


def invalidate_index(course_id: int) -> None:
    with _lock:
        _cache.pop(course_id, None)


def _load_index(course_id: int, db: Session) -> CourseIndex:
    rows = (
        db.query(Chunk, Document.title)
        .join(Document, Chunk.document_id == Document.id)
        .filter(Chunk.course_id == course_id)
        .order_by(Chunk.id)
        .all()
    )
    chunks = []
    for chunk, title in rows:
        vec = None
        if chunk.vector:
            try:
                vec = bytes_to_vector(chunk.vector, settings.embedding_dim)
            except Exception:
                vec = None
        chunks.append(
            {
                "id": chunk.id,
                "document_id": chunk.document_id,
                "document": title,
                "page": chunk.page,
                "content": chunk.content,
                "vector": vec,
            }
        )
    return CourseIndex(chunks, settings.embedding_dim)


def get_index(course_id: int, db: Session) -> CourseIndex:
    count = (
        db.query(func.count(Chunk.id)).filter(Chunk.course_id == course_id).scalar() or 0
    )
    with _lock:
        cached = _cache.get(course_id)
        if cached and cached[0] == count:
            return cached[1]
    index = _load_index(course_id, db)
    with _lock:
        _cache[course_id] = (count, index)
    return index


def search_chunks(
    course_id: int,
    query: str,
    db: Session,
    top_k: int = 8,
    document_ids: Optional[List[int]] = None,
) -> List[dict]:
    index = get_index(course_id, db)
    return index.search(query, top_k=top_k, document_ids=document_ids)


def build_chunk_vector(text: str) -> bytes:
    return vector_to_bytes(embed_text(text, settings.embedding_dim))
