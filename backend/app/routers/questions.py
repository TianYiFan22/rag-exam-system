import json
import re
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_teacher
from ..models import Chunk, Course, Question, Tag, User
from ..schemas import BulkQuestionIn, QuestionIn, TagIn
from ..utils import question_dict

router = APIRouter(prefix="/api/questions", tags=["题库"])
tag_router = APIRouter(prefix="/api/tags", tags=["标签"])

ALLOWED_TYPES = {"single", "multiple", "judge", "fill", "short"}
TYPE_LABELS = {
    "single": "单选题",
    "multiple": "多选题",
    "judge": "判断题",
    "fill": "填空题",
    "short": "简答题",
}
TAG_COLORS = ["blue", "geekblue", "purple", "cyan", "green", "orange", "magenta"]


def _clean_option(text: str) -> str:
    return re.sub(r"^\s*[A-Ha-h]\s*[\.\、\)）:：]\s*", "", str(text)).strip()


def validate_question(qtype: str, options: List[str], answer: List[str]) -> None:
    if qtype not in ALLOWED_TYPES:
        raise HTTPException(status_code=400, detail="不支持的题型")
    options = [str(o).strip() for o in options if str(o).strip()]
    answer = [str(a).strip() for a in answer if str(a).strip()]
    if qtype in ("single", "multiple"):
        if len(options) < (2 if qtype == "single" else 3):
            raise HTTPException(status_code=400, detail="选择题选项数量不足")
        letters = [a.upper()[:1] for a in answer]
        valid = {chr(65 + i) for i in range(len(options))}
        if any(letter not in valid for letter in letters):
            raise HTTPException(status_code=400, detail="答案字母超出了选项范围")
        if qtype == "single" and len(letters) != 1:
            raise HTTPException(status_code=400, detail="单选题只能有一个正确答案")
        if qtype == "multiple" and len(set(letters)) < 2:
            raise HTTPException(status_code=400, detail="多选题至少需要两个正确答案")
    elif qtype == "judge":
        if not answer or answer[0] not in ("正确", "错误"):
            raise HTTPException(status_code=400, detail="判断题答案应为“正确”或“错误”")
    elif qtype in ("fill", "short"):
        if not answer:
            raise HTTPException(status_code=400, detail="请填写参考答案")


def get_or_create_tags(db: Session, course_id: int, names: List[str]) -> List[Tag]:
    tags: List[Tag] = []
    for raw in names:
        name = str(raw).strip()
        if not name:
            continue
        tag = db.query(Tag).filter(Tag.course_id == course_id, Tag.name == name).first()
        if not tag:
            color = TAG_COLORS[(len(name) + course_id) % len(TAG_COLORS)]
            tag = Tag(course_id=course_id, name=name[:64], color=color)
            db.add(tag)
            db.flush()
        if tag not in tags:
            tags.append(tag)
    return tags


def _build_question(db: Session, course_id: int, payload: QuestionIn, user_id: int) -> Question:
    qtype = payload.type
    options = [_clean_option(o) for o in payload.options if str(o).strip()]
    answer = [str(a).strip() for a in payload.answer if str(a).strip()]
    validate_question(qtype, options, answer)
    if qtype == "judge":
        options = ["正确", "错误"]
        answer = [answer[0]]
    if qtype in ("fill", "short"):
        options = []

    valid_chunk_ids = []
    if payload.source_chunk_ids:
        rows = (
            db.query(Chunk.id)
            .filter(Chunk.course_id == course_id, Chunk.id.in_(payload.source_chunk_ids))
            .all()
        )
        valid_chunk_ids = [row[0] for row in rows]

    question = Question(
        course_id=course_id,
        type=qtype,
        stem=payload.stem.strip(),
        options=json.dumps(options, ensure_ascii=False),
        answer=json.dumps(answer, ensure_ascii=False),
        explanation=payload.explanation.strip(),
        difficulty=max(1, min(5, int(payload.difficulty or 3))),
        source_chunk_ids=json.dumps(valid_chunk_ids),
        source_note=payload.source_note.strip()[:255],
        ai_generated=bool(payload.ai_generated),
        created_by=user_id,
    )
    question.tags = get_or_create_tags(db, course_id, payload.tags)
    db.add(question)
    db.flush()
    return question


@router.get("")
def list_questions(
    course_id: int,
    type: Optional[str] = None,
    difficulty: Optional[int] = None,
    tag_id: Optional[int] = None,
    q: Optional[str] = None,
    page: int = Query(1, ge=1),
    page_size: int = Query(10, ge=1, le=100),
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    if not db.get(Course, course_id):
        raise HTTPException(status_code=404, detail="课程不存在")
    query = db.query(Question).filter(Question.course_id == course_id)
    if type:
        query = query.filter(Question.type == type)
    if difficulty:
        query = query.filter(Question.difficulty == difficulty)
    if tag_id:
        query = query.filter(Question.tags.any(Tag.id == tag_id))
    if q and q.strip():
        query = query.filter(Question.stem.contains(q.strip()))
    total = query.count()
    rows = (
        query.order_by(Question.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "items": [question_dict(row, with_answer=True) for row in rows],
    }


@router.post("")
def create_question(
    payload: QuestionIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher),
):
    if not db.get(Course, payload.course_id):
        raise HTTPException(status_code=404, detail="课程不存在")
    if not payload.stem.strip():
        raise HTTPException(status_code=400, detail="题干不能为空")
    question = _build_question(db, payload.course_id, payload, user.id)
    db.commit()
    db.refresh(question)
    return question_dict(question, with_sources=True, db=db)


@router.post("/bulk")
def bulk_create(
    payload: BulkQuestionIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher),
):
    if not db.get(Course, payload.course_id):
        raise HTTPException(status_code=404, detail="课程不存在")
    if not payload.questions:
        raise HTTPException(status_code=400, detail="没有待保存的题目")
    if len(payload.questions) > 50:
        raise HTTPException(status_code=400, detail="单次最多保存 50 道题")
    created = []
    for item in payload.questions:
        if not item.stem.strip():
            continue
        question = _build_question(db, payload.course_id, item, user.id)
        created.append(question)
    db.commit()
    return {"message": f"已保存 {len(created)} 道题", "count": len(created)}


@router.get("/{question_id}")
def get_question(
    question_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    question = db.get(Question, question_id)
    if not question:
        raise HTTPException(status_code=404, detail="题目不存在")
    return question_dict(question, with_sources=True, db=db)


@router.put("/{question_id}")
def update_question(
    question_id: int,
    payload: QuestionIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    question = db.get(Question, question_id)
    if not question:
        raise HTTPException(status_code=404, detail="题目不存在")
    if not payload.stem.strip():
        raise HTTPException(status_code=400, detail="题干不能为空")
    qtype = payload.type
    options = [_clean_option(o) for o in payload.options if str(o).strip()]
    answer = [str(a).strip() for a in payload.answer if str(a).strip()]
    validate_question(qtype, options, answer)
    if qtype == "judge":
        options = ["正确", "错误"]
        answer = [answer[0]]
    if qtype in ("fill", "short"):
        options = []

    question.type = qtype
    question.stem = payload.stem.strip()
    question.options = json.dumps(options, ensure_ascii=False)
    question.answer = json.dumps(answer, ensure_ascii=False)
    question.explanation = payload.explanation.strip()
    question.difficulty = max(1, min(5, int(payload.difficulty or 3)))
    if payload.source_chunk_ids:
        rows = (
            db.query(Chunk.id)
            .filter(Chunk.course_id == question.course_id, Chunk.id.in_(payload.source_chunk_ids))
            .all()
        )
        question.source_chunk_ids = json.dumps([row[0] for row in rows])
    question.source_note = payload.source_note.strip()[:255]
    question.tags = get_or_create_tags(db, question.course_id, payload.tags)
    db.commit()
    db.refresh(question)
    return question_dict(question, with_sources=True, db=db)


@router.delete("/{question_id}")
def delete_question(
    question_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    question = db.get(Question, question_id)
    if not question:
        raise HTTPException(status_code=404, detail="题目不存在")
    db.delete(question)
    db.commit()
    return {"message": "已删除题目"}


@tag_router.get("")
def list_tags(
    course_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    tags = db.query(Tag).filter(Tag.course_id == course_id).order_by(Tag.id).all()
    counts = {}
    for tag in tags:
        counts[tag.id] = len(tag.questions)
    return {
        "items": [
            {"id": tag.id, "name": tag.name, "color": tag.color, "question_count": counts.get(tag.id, 0)}
            for tag in tags
        ]
    }


@tag_router.post("")
def create_tag(
    payload: TagIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="标签名称不能为空")
    exists = db.query(Tag).filter(Tag.course_id == payload.course_id, Tag.name == name).first()
    if exists:
        return {"id": exists.id, "name": exists.name, "color": exists.color}
    tag = Tag(course_id=payload.course_id, name=name[:64], color=payload.color or "blue")
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return {"id": tag.id, "name": tag.name, "color": tag.color}


@tag_router.delete("/{tag_id}")
def delete_tag(
    tag_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    tag = db.get(Tag, tag_id)
    if not tag:
        raise HTTPException(status_code=404, detail="标签不存在")
    db.delete(tag)
    db.commit()
    return {"message": "已删除标签"}
