from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import require_teacher
from ..models import Course, Exam, Paper, PaperQuestion, Question, User
from ..schemas import PaperGenerateIn, PaperUpdateIn
from ..services.paper import PaperError, generate_paper
from ..utils import paper_dict

router = APIRouter(prefix="/api/papers", tags=["试卷"])


@router.get("")
def list_papers(
    course_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    if not db.get(Course, course_id):
        raise HTTPException(status_code=404, detail="课程不存在")
    papers = (
        db.query(Paper)
        .filter(Paper.course_id == course_id)
        .order_by(Paper.id.desc())
        .all()
    )
    items = []
    for paper in papers:
        data = paper_dict(paper, db)
        data["exam_count"] = db.query(Exam).filter(Exam.paper_id == paper.id).count()
        items.append(data)
    return {"items": items}


@router.post("/generate")
def generate(
    payload: PaperGenerateIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher),
):
    if not db.get(Course, payload.course_id):
        raise HTTPException(status_code=404, detail="课程不存在")
    try:
        paper = generate_paper(
            db,
            course_id=payload.course_id,
            title=payload.title,
            description=payload.description,
            duration_min=payload.duration_min,
            rules=payload.rules,
            pass_ratio=payload.pass_ratio,
            created_by=user.id,
        )
    except PaperError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return paper_dict(paper, db, with_questions=True)


@router.get("/{paper_id}")
def get_paper(
    paper_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=404, detail="试卷不存在")
    data = paper_dict(paper, db, with_questions=True)
    data["exam_count"] = db.query(Exam).filter(Exam.paper_id == paper.id).count()
    return data


@router.put("/{paper_id}")
def update_paper(
    paper_id: int,
    payload: PaperUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=404, detail="试卷不存在")
    if payload.title is not None:
        if not payload.title.strip():
            raise HTTPException(status_code=400, detail="试卷名称不能为空")
        paper.title = payload.title.strip()
    if payload.description is not None:
        paper.description = payload.description.strip()
    if payload.duration_min is not None:
        paper.duration_min = max(1, int(payload.duration_min))

    if payload.items is not None:
        if not payload.items:
            raise HTTPException(status_code=400, detail="试卷至少需要一道题")
        seen = set()
        total = 0.0
        new_items = []
        for seq, item in enumerate(payload.items, start=1):
            if item.question_id in seen:
                raise HTTPException(status_code=400, detail="试卷中存在重复题目")
            seen.add(item.question_id)
            question = db.get(Question, item.question_id)
            if not question or question.course_id != paper.course_id:
                raise HTTPException(status_code=400, detail="题目不属于当前课程")
            score = round(max(0.5, float(item.score)), 1)
            total += score
            new_items.append(PaperQuestion(question_id=question.id, score=score, seq=seq))
        paper.items.clear()
        db.flush()
        for new_item in new_items:
            new_item.paper_id = paper.id
            db.add(new_item)
        paper.total_score = round(total, 1)
        if payload.pass_score is not None:
            paper.pass_score = round(max(0, min(total, float(payload.pass_score))), 1)

    if payload.pass_score is not None and payload.items is None:
        paper.pass_score = round(max(0, min(paper.total_score, float(payload.pass_score))), 1)

    db.commit()
    db.refresh(paper)
    return paper_dict(paper, db, with_questions=True)


@router.delete("/{paper_id}")
def delete_paper(
    paper_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    paper = db.get(Paper, paper_id)
    if not paper:
        raise HTTPException(status_code=404, detail="试卷不存在")
    exam_count = db.query(Exam).filter(Exam.paper_id == paper.id).count()
    if exam_count:
        raise HTTPException(status_code=400, detail="该试卷已关联考试，请先删除相关考试")
    db.delete(paper)
    db.commit()
    return {"message": "已删除试卷"}
