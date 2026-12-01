from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..config import settings
from ..database import get_db
from ..deps import require_teacher
from ..models import Course, User
from ..rag.generator import GenerationError, generate_questions
from ..schemas import GenerationIn
from ..services.llm import llm_service

router = APIRouter(prefix="/api/generation", tags=["AI 出题"])


@router.get("/status")
def generation_status(_: User = Depends(require_teacher)):
    return {
        "llm_enabled": llm_service.enabled,
        "model": settings.llm_model if llm_service.enabled else "",
        "base_url": settings.llm_base_url if llm_service.enabled else "",
        "embedding": "local-hashed-vector",
        "message": (
            "已接入大模型，将严格基于检索原文生成试题"
            if llm_service.enabled
            else "未配置 LLM_API_KEY，当前使用离线规则引擎（仍基于原文检索）"
        ),
    }


@router.post("/questions")
def generate(
    payload: GenerationIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher),
):
    course = db.get(Course, payload.course_id)
    if not course:
        raise HTTPException(status_code=404, detail="课程不存在")
    if not payload.topic.strip():
        raise HTTPException(status_code=400, detail="请输入知识点或主题")
    try:
        result = generate_questions(
            db,
            course,
            topic=payload.topic.strip(),
            counts=payload.counts,
            difficulty=payload.difficulty,
            document_ids=payload.document_ids,
            tags=payload.tags,
            top_k=payload.top_k,
        )
    except GenerationError as exc:
        raise HTTPException(status_code=400, detail=str(exc))
    return result
