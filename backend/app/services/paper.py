import random
from typing import List

from sqlalchemy.orm import Session

from ..models import Exam, Paper, PaperQuestion, Question
from ..rag.generator import TYPE_LABELS


class PaperError(Exception):
    pass


def generate_paper(
    db: Session,
    course_id: int,
    title: str,
    description: str,
    duration_min: int,
    rules: List,
    pass_ratio: float = 0.6,
    created_by: int = None,
) -> Paper:
    if not rules:
        raise PaperError("请至少配置一条组卷规则")
    if not title.strip():
        raise PaperError("请输入试卷名称")

    all_questions = db.query(Question).filter(Question.course_id == course_id).all()
    if not all_questions:
        raise PaperError("题库为空，请先录入或 AI 生成试题")

    used = set()
    selected = []  # (question, score)

    for rule in rules:
        qtype = rule.type
        count = int(rule.count)
        if qtype not in TYPE_LABELS:
            raise PaperError(f"未知题型：{qtype}")
        if count <= 0:
            continue
        candidates = [
            q
            for q in all_questions
            if q.type == qtype and q.id not in used
        ]
        if rule.difficulty:
            candidates = [q for q in candidates if q.difficulty == int(rule.difficulty)]
        if rule.tag_ids:
            tag_set = set(rule.tag_ids)
            candidates = [q for q in candidates if tag_set & {t.id for t in q.tags}]

        if len(candidates) < count:
            raise PaperError(
                f"{TYPE_LABELS.get(qtype, qtype)}数量不足：本次需要 {count} 道，"
                f"当前筛选条件下仅有 {len(candidates)} 道可用，请调整规则或补充题库"
            )
        random.shuffle(candidates)
        for question in candidates[:count]:
            selected.append((question, float(rule.score)))
            used.add(question.id)

    if not selected:
        raise PaperError("组卷结果为空，请检查规则")

    total_score = round(sum(score for _, score in selected), 1)
    paper = Paper(
        course_id=course_id,
        title=title.strip(),
        description=description.strip(),
        duration_min=max(1, int(duration_min or 60)),
        total_score=total_score,
        pass_score=round(total_score * max(0.1, min(1.0, pass_ratio)), 1),
        status="ready",
        created_by=created_by,
    )
    db.add(paper)
    db.flush()
    for seq, (question, score) in enumerate(selected, start=1):
        db.add(
            PaperQuestion(
                paper_id=paper.id,
                question_id=question.id,
                score=score,
                seq=seq,
            )
        )
    db.commit()
    db.refresh(paper)
    return paper


def create_exam_from_paper(
    db: Session,
    paper: Paper,
    title: str,
    description: str,
    start_at,
    end_at,
    duration_min: int,
    status: str,
    created_by: int,
) -> Exam:
    exam = Exam(
        paper_id=paper.id,
        course_id=paper.course_id,
        title=title,
        description=description,
        start_at=start_at,
        end_at=end_at,
        duration_min=duration_min or paper.duration_min,
        status=status,
        created_by=created_by,
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)
    return exam
