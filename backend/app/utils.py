import json
import re
from datetime import datetime
from typing import Any, List, Optional

from sqlalchemy.orm import Session

from .models import Chunk, Document, Paper, Question


def jloads(value: Optional[str], default: Any) -> Any:
    if not value:
        return default
    if isinstance(value, (list, dict)):
        return value
    try:
        return json.loads(value)
    except (TypeError, ValueError):
        return default


def jdumps(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False)


def parse_dt(value: Optional[str]) -> Optional[datetime]:
    if not value:
        return None
    text = str(value).strip().replace("Z", "+00:00")
    try:
        dt = datetime.fromisoformat(text)
    except ValueError:
        return None
    if dt.tzinfo is not None:
        dt = dt.astimezone().replace(tzinfo=None)
    return dt


def to_iso(dt: Optional[datetime]) -> Optional[str]:
    return dt.isoformat(timespec="seconds") if dt else None


def clean_text(text: str) -> str:
    return re.sub(r"[ \t]+", " ", (text or "").replace("\u3000", " ")).strip()


def question_dict(
    q: Question,
    with_answer: bool = True,
    db: Optional[Session] = None,
    with_sources: bool = False,
) -> dict:
    data = {
        "id": q.id,
        "course_id": q.course_id,
        "type": q.type,
        "stem": q.stem,
        "options": jloads(q.options, []),
        "difficulty": q.difficulty,
        "explanation": q.explanation,
        "ai_generated": bool(q.ai_generated),
        "tags": [{"id": t.id, "name": t.name, "color": t.color} for t in q.tags],
        "source_chunk_ids": jloads(q.source_chunk_ids, []),
        "source_note": q.source_note or "",
        "created_at": to_iso(q.created_at),
    }
    if with_answer:
        data["answer"] = jloads(q.answer, [])
    if with_sources and db is not None:
        ids = data["source_chunk_ids"]
        if ids:
            rows = (
                db.query(Chunk, Document.title)
                .join(Document, Chunk.document_id == Document.id)
                .filter(Chunk.id.in_(ids))
                .all()
            )
            data["sources"] = [
                {
                    "chunk_id": chunk.id,
                    "document": title,
                    "page": chunk.page,
                    "content": chunk.content,
                }
                for chunk, title in rows
            ]
        else:
            data["sources"] = []
    return data


def paper_dict(p: Paper, db: Optional[Session] = None, with_questions: bool = False) -> dict:
    items = sorted(p.items, key=lambda i: (i.seq or 0, i.id))
    type_count: dict = {}
    for item in items:
        if item.question:
            type_count[item.question.type] = type_count.get(item.question.type, 0) + 1
    data = {
        "id": p.id,
        "course_id": p.course_id,
        "title": p.title,
        "description": p.description,
        "duration_min": p.duration_min,
        "total_score": p.total_score,
        "pass_score": p.pass_score,
        "status": p.status,
        "question_count": len(items),
        "type_count": type_count,
        "created_at": to_iso(p.created_at),
    }
    if with_questions:
        data["items"] = [
            {
                "id": item.id,
                "score": item.score,
                "seq": item.seq,
                "question": question_dict(item.question, with_answer=True, db=db),
            }
            for item in items
            if item.question
        ]
    return data


def exam_dict(exam, db: Session, user_id: Optional[int] = None, detailed: bool = False) -> dict:
    attempts = exam.attempts or []
    data = {
        "id": exam.id,
        "course_id": exam.course_id,
        "paper_id": exam.paper_id,
        "title": exam.title,
        "description": exam.description,
        "start_at": to_iso(exam.start_at),
        "end_at": to_iso(exam.end_at),
        "duration_min": exam.duration_min,
        "status": exam.status,
        "paper_title": exam.paper.title if exam.paper else "",
        "total_score": exam.paper.total_score if exam.paper else 0,
        "pass_score": exam.paper.pass_score if exam.paper else 0,
        "question_count": len(exam.paper.items) if exam.paper else 0,
        "participant_count": len(attempts),
        "submitted_count": len([a for a in attempts if a.status in ("submitted", "graded")]),
        "created_at": to_iso(exam.created_at),
    }
    if user_id is not None:
        mine = next((a for a in attempts if a.student_id == user_id), None)
        data["my_attempt"] = (
            {
                "id": mine.id,
                "status": mine.status,
                "score": mine.score,
                "submitted_at": to_iso(mine.submitted_at),
            }
            if mine
            else None
        )
    if detailed:
        data["attempts"] = [
            {
                "id": a.id,
                "student_id": a.student_id,
                "student_name": a.student.name if a.student else "",
                "status": a.status,
                "score": a.score,
                "objective_score": a.objective_score,
                "subjective_score": a.subjective_score,
                "started_at": to_iso(a.started_at),
                "submitted_at": to_iso(a.submitted_at),
            }
            for a in attempts
        ]
    return data


def clamp(value: float, low: float, high: float) -> float:
    return max(low, min(high, value))


def tag_names(tags: List[Any]) -> List[str]:
    return [t.name if hasattr(t, "name") else str(t) for t in tags]
