from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_teacher
from ..models import Chunk, Course, Document, Exam, Paper, Question, User
from ..schemas import CourseIn

router = APIRouter(prefix="/api/courses", tags=["课程"])


def course_dict(course: Course, db: Session) -> dict:
    return {
        "id": course.id,
        "name": course.name,
        "description": course.description,
        "created_at": course.created_at.isoformat(timespec="seconds") if course.created_at else None,
        "document_count": db.query(func.count(Document.id)).filter(Document.course_id == course.id).scalar() or 0,
        "question_count": db.query(func.count(Question.id)).filter(Question.course_id == course.id).scalar() or 0,
        "paper_count": db.query(func.count(Paper.id)).filter(Paper.course_id == course.id).scalar() or 0,
        "exam_count": db.query(func.count(Exam.id)).filter(Exam.course_id == course.id).scalar() or 0,
        "chunk_count": db.query(func.count(Chunk.id)).filter(Chunk.course_id == course.id).scalar() or 0,
    }


@router.get("")
def list_courses(db: Session = Depends(get_db), _: User = Depends(get_current_user)):
    courses = db.query(Course).order_by(Course.id).all()
    return {"items": [course_dict(course, db) for course in courses]}


@router.post("")
def create_course(
    payload: CourseIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher),
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=400, detail="课程名称不能为空")
    exists = db.query(Course).filter(Course.name == name).first()
    if exists:
        raise HTTPException(status_code=400, detail="同名课程已存在")
    course = Course(name=name, description=payload.description.strip(), created_by=user.id)
    db.add(course)
    db.commit()
    db.refresh(course)
    return course_dict(course, db)
