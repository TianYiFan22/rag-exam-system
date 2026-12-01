import uuid
from pathlib import Path
from typing import List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import require_teacher
from ..models import Chunk, Course, Document, User
from ..rag.chunker import chunk_pages
from ..rag.extractor import ExtractError, extract_document
from ..rag.store import build_chunk_vector, invalidate_index, search_chunks
from ..utils import to_iso

router = APIRouter(prefix="/api/knowledge", tags=["知识库"])

ALLOWED_EXTS = {"pdf", "txt", "md", "markdown"}


def document_dict(doc: Document) -> dict:
    return {
        "id": doc.id,
        "course_id": doc.course_id,
        "title": doc.title,
        "filename": doc.filename,
        "ext": doc.ext,
        "size": doc.size,
        "pages": doc.pages,
        "chunk_count": doc.chunk_count,
        "status": doc.status,
        "error": doc.error or "",
        "created_at": to_iso(doc.created_at),
    }


def ensure_course(db: Session, course_id: int) -> Course:
    course = db.get(Course, course_id)
    if not course:
        raise HTTPException(status_code=404, detail="课程不存在")
    return course


@router.get("/documents")
def list_documents(
    course_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    ensure_course(db, course_id)
    docs = (
        db.query(Document)
        .filter(Document.course_id == course_id)
        .order_by(Document.id.desc())
        .all()
    )
    return {"items": [document_dict(doc) for doc in docs]}


@router.post("/documents")
async def upload_document(
    course_id: int = Form(...),
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher),
):
    ensure_course(db, course_id)
    filename = file.filename or "未命名文档"
    ext = Path(filename).suffix.lower().lstrip(".")
    if ext not in ALLOWED_EXTS:
        raise HTTPException(status_code=400, detail="仅支持 PDF、TXT、Markdown 文件")

    content = await file.read()
    max_bytes = settings.max_upload_mb * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(status_code=400, detail=f"文件不能超过 {settings.max_upload_mb} MB")
    if not content:
        raise HTTPException(status_code=400, detail="文件内容为空")

    stored_name = f"{uuid.uuid4().hex}.{ext}"
    target = settings.upload_dir / stored_name
    target.write_bytes(content)

    doc = Document(
        course_id=course_id,
        title=Path(filename).stem,
        filename=filename,
        stored_name=stored_name,
        ext=ext,
        size=len(content),
        status="processing",
    )
    db.add(doc)
    db.commit()
    db.refresh(doc)

    try:
        pages, page_count = extract_document(target, ext)
        chunks = chunk_pages(pages)
        if not chunks:
            raise ExtractError("未能切分出有效文本片段，请检查文档内容")
        for seq, chunk in enumerate(chunks, start=1):
            db.add(
                Chunk(
                    document_id=doc.id,
                    course_id=course_id,
                    seq=seq,
                    page=chunk["page"],
                    content=chunk["content"],
                    vector=build_chunk_vector(chunk["content"]),
                )
            )
        doc.pages = page_count
        doc.chunk_count = len(chunks)
        doc.status = "ready"
        db.commit()
        db.refresh(doc)
        invalidate_index(course_id)
    except ExtractError as exc:
        doc.status = "failed"
        doc.error = str(exc)
        db.commit()
        try:
            target.unlink(missing_ok=True)
        except OSError:
            pass
        raise HTTPException(status_code=400, detail=str(exc))
    except Exception as exc:
        doc.status = "failed"
        doc.error = str(exc)
        db.commit()
        try:
            target.unlink(missing_ok=True)
        except OSError:
            pass
        raise HTTPException(status_code=500, detail=f"文档入库失败：{exc}")

    return document_dict(doc)


@router.delete("/documents/{document_id}")
def delete_document(
    document_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    doc = db.get(Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    course_id = doc.course_id
    if doc.stored_name:
        try:
            (settings.upload_dir / doc.stored_name).unlink(missing_ok=True)
        except OSError:
            pass
    db.delete(doc)
    db.commit()
    invalidate_index(course_id)
    return {"message": "已删除文档及其索引"}


@router.get("/documents/{document_id}/chunks")
def list_chunks(
    document_id: int,
    page: int = Query(1, ge=1),
    page_size: int = Query(20, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    doc = db.get(Document, document_id)
    if not doc:
        raise HTTPException(status_code=404, detail="文档不存在")
    query = db.query(Chunk).filter(Chunk.document_id == document_id)
    total = query.count()
    rows = (
        query.order_by(Chunk.seq)
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "total": total,
        "items": [
            {
                "id": chunk.id,
                "seq": chunk.seq,
                "page": chunk.page,
                "content": chunk.content,
            }
            for chunk in rows
        ],
        "document": document_dict(doc),
    }


@router.get("/search")
def search(
    course_id: int,
    q: str,
    top_k: int = Query(8, ge=1, le=20),
    document_ids: Optional[str] = None,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    ensure_course(db, course_id)
    if not q.strip():
        raise HTTPException(status_code=400, detail="请输入检索内容")
    doc_ids: Optional[List[int]] = None
    if document_ids:
        try:
            doc_ids = [int(item) for item in document_ids.split(",") if item.strip()]
        except ValueError:
            doc_ids = None
    results = search_chunks(course_id, q, db, top_k=top_k, document_ids=doc_ids)
    return {"query": q, "items": results}
