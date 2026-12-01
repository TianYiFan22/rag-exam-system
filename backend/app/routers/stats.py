from collections import Counter, defaultdict
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user
from ..models import Attempt, Chunk, Course, Document, Exam, Paper, Question, User
from ..utils import jloads, to_iso

router = APIRouter(prefix="/api/stats", tags=["统计"])


def _finished(attempt: Attempt) -> bool:
    return attempt.status in ("submitted", "graded")


@router.get("/overview")
def overview(
    course_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    doc_query = db.query(func.count(Document.id))
    chunk_query = db.query(func.count(Chunk.id))
    question_query = db.query(func.count(Question.id))
    paper_query = db.query(func.count(Paper.id))
    exam_query = db.query(func.count(Exam.id))
    if course_id:
        doc_query = doc_query.filter(Document.course_id == course_id)
        chunk_query = chunk_query.filter(Chunk.course_id == course_id)
        question_query = question_query.filter(Question.course_id == course_id)
        paper_query = paper_query.filter(Paper.course_id == course_id)
        exam_query = exam_query.filter(Exam.course_id == course_id)

    if user.role == "student":
        query = db.query(Attempt).filter(Attempt.student_id == user.id)
        if course_id:
            query = query.join(Exam, Attempt.exam_id == Exam.id).filter(Exam.course_id == course_id)
        attempts = query.all()
        finished = [a for a in attempts if _finished(a)]
        percentages = []
        for attempt in finished:
            total = attempt.exam.paper.total_score if attempt.exam and attempt.exam.paper else 0
            if total:
                percentages.append(attempt.score / total * 100)
        recent = sorted(finished, key=lambda a: a.submitted_at or a.started_at, reverse=True)[:5]
        return {
            "role": "student",
            "stats": {
                "finished_count": len(finished),
                "in_progress_count": len([a for a in attempts if a.status == "in_progress"]),
                "avg_score": round(sum(percentages) / len(percentages), 1) if percentages else 0,
                "best_score": round(max(percentages), 1) if percentages else 0,
                "pass_count": len([p for p in percentages if p >= 60]),
            },
            "recent_results": [
                {
                    "attempt_id": a.id,
                    "exam_id": a.exam_id,
                    "exam_title": a.exam.title if a.exam else "",
                    "score": a.score,
                    "total_score": a.exam.paper.total_score if a.exam and a.exam.paper else 0,
                    "status": a.status,
                    "submitted_at": to_iso(a.submitted_at),
                }
                for a in recent
            ],
        }

    attempts_query = db.query(Attempt).join(Exam, Attempt.exam_id == Exam.id)
    if course_id:
        attempts_query = attempts_query.filter(Exam.course_id == course_id)
    attempts = attempts_query.all()
    finished = [a for a in attempts if _finished(a)]
    percentages = []
    passed = 0
    for attempt in finished:
        paper = attempt.exam.paper if attempt.exam else None
        total = paper.total_score if paper else 0
        if total:
            percent = attempt.score / total * 100
            percentages.append(percent)
            if attempt.score >= (paper.pass_score or total * 0.6):
                passed += 1

    type_query = db.query(Question.type, func.count(Question.id)).group_by(Question.type)
    if course_id:
        type_query = type_query.filter(Question.course_id == course_id)
    type_rows = type_query.all()
    exams_query = db.query(Exam)
    if course_id:
        exams_query = exams_query.filter(Exam.course_id == course_id)
    exams = exams_query.order_by(Exam.id.desc()).limit(5).all()
    recent_exams = []
    for exam in exams:
        exam_attempts = [a for a in exam.attempts if _finished(a)]
        total = exam.paper.total_score if exam.paper else 0
        avg = (
            sum(a.score / total * 100 for a in exam_attempts) / len(exam_attempts)
            if exam_attempts and total
            else 0
        )
        recent_exams.append(
            {
                "id": exam.id,
                "title": exam.title,
                "status": exam.status,
                "participant_count": len(exam.attempts),
                "submitted_count": len(exam_attempts),
                "avg_percent": round(avg, 1),
                "start_at": to_iso(exam.start_at),
                "end_at": to_iso(exam.end_at),
            }
        )

    return {
        "role": "teacher",
        "stats": {
            "document_count": doc_query.scalar() or 0,
            "chunk_count": chunk_query.scalar() or 0,
            "question_count": question_query.scalar() or 0,
            "paper_count": paper_query.scalar() or 0,
            "exam_count": exam_query.scalar() or 0,
            "attempt_count": len(attempts),
            "finished_count": len(finished),
            "avg_percent": round(sum(percentages) / len(percentages), 1) if percentages else 0,
            "pass_rate": round(passed / len(finished) * 100, 1) if finished else 0,
        },
        "question_types": [{"type": t, "count": c} for t, c in type_rows],
        "recent_exams": recent_exams,
    }


@router.get("/exam/{exam_id}")
def exam_stats(
    exam_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    if user.role != "teacher":
        raise HTTPException(status_code=403, detail="该操作仅教师可用")
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="考试不存在")
    paper = exam.paper
    total_score = paper.total_score if paper else 0
    attempts = exam.attempts
    finished = [a for a in attempts if _finished(a) and a.status == "graded"] or [
        a for a in attempts if _finished(a)
    ]
    percentages = []
    for attempt in finished:
        if total_score:
            percentages.append(round(attempt.score / total_score * 100, 1))

    buckets = Counter()
    for percent in percentages:
        if percent < 60:
            buckets["0-59"] += 1
        elif percent < 70:
            buckets["60-69"] += 1
        elif percent < 80:
            buckets["70-79"] += 1
        elif percent < 90:
            buckets["80-89"] += 1
        else:
            buckets["90-100"] += 1

    question_rows = []
    if paper:
        for item in sorted(paper.items, key=lambda x: x.seq):
            question = item.question
            if not question:
                continue
            relevant = [
                answer
                for attempt in attempts
                for answer in attempt.answers
                if answer.question_id == question.id and answer.graded
            ]
            awarded = sum(answer.score or 0 for answer in relevant)
            possible = sum(answer.max_score or item.score for answer in relevant)
            rate = round(awarded / possible * 100, 1) if possible else 0
            answered = 0
            for answer in relevant:
                value = jloads(answer.answer, answer.answer)
                if value not in (None, "", [], "''"):
                    answered += 1
            question_rows.append(
                {
                    "question_id": question.id,
                    "seq": item.seq,
                    "type": question.type,
                    "stem": question.stem if len(question.stem) <= 60 else question.stem[:60] + "…",
                    "score": item.score,
                    "answer_count": answered,
                    "graded_count": len(relevant),
                    "avg_rate": rate,
                    "difficulty": question.difficulty,
                }
            )

    tag_totals = defaultdict(lambda: {"awarded": 0.0, "possible": 0.0, "count": 0})
    if paper:
        for item in paper.items:
            question = item.question
            if not question:
                continue
            relevant = [
                answer
                for attempt in attempts
                for answer in attempt.answers
                if answer.question_id == question.id and answer.graded
            ]
            for tag in question.tags:
                tag_totals[tag.name]["awarded"] += sum(answer.score or 0 for answer in relevant)
                tag_totals[tag.name]["possible"] += sum(
                    answer.max_score or item.score for answer in relevant
                )
                tag_totals[tag.name]["count"] += len(relevant)
    tag_stats = [
        {
            "name": name,
            "avg_rate": round(value["awarded"] / value["possible"] * 100, 1)
            if value["possible"]
            else 0,
            "answer_count": value["count"],
        }
        for name, value in tag_totals.items()
    ]
    tag_stats.sort(key=lambda x: x["avg_rate"])

    ranking = sorted(
        [
            {
                "attempt_id": attempt.id,
                "student_id": attempt.student_id,
                "student_name": attempt.student.name if attempt.student else "",
                "score": attempt.score,
                "percent": round(attempt.score / total_score * 100, 1) if total_score else 0,
                "status": attempt.status,
                "submitted_at": to_iso(attempt.submitted_at),
            }
            for attempt in attempts
            if _finished(attempt)
        ],
        key=lambda x: x["score"],
        reverse=True,
    )

    return {
        "exam": {
            "id": exam.id,
            "title": exam.title,
            "status": exam.status,
            "paper_title": paper.title if paper else "",
            "total_score": total_score,
            "pass_score": paper.pass_score if paper else 0,
            "duration_min": exam.duration_min,
            "start_at": to_iso(exam.start_at),
            "end_at": to_iso(exam.end_at),
        },
        "summary": {
            "participant_count": len(attempts),
            "submitted_count": len([a for a in attempts if _finished(a)]),
            "graded_count": len([a for a in attempts if a.status == "graded"]),
            "in_progress_count": len([a for a in attempts if a.status == "in_progress"]),
            "avg_percent": round(sum(percentages) / len(percentages), 1) if percentages else 0,
            "max_percent": max(percentages) if percentages else 0,
            "min_percent": min(percentages) if percentages else 0,
            "pass_rate": round(
                len([p for p in percentages if p >= (paper.pass_score / total_score * 100 if total_score and paper else 60)])
                / len(percentages)
                * 100,
                1,
            )
            if percentages
            else 0,
        },
        "distribution": [
            {"range": name, "count": buckets.get(name, 0)}
            for name in ["0-59", "60-69", "70-79", "80-89", "90-100"]
        ],
        "questions": question_rows,
        "tags": tag_stats,
        "ranking": ranking,
    }


@router.get("/questions")
def question_stats(
    course_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    if not db.get(Course, course_id):
        raise HTTPException(status_code=404, detail="课程不存在")
    questions = db.query(Question).filter(Question.course_id == course_id).all()
    type_count = Counter(question.type for question in questions)
    diff_count = Counter(question.difficulty for question in questions)
    tag_count = Counter()
    for question in questions:
        for tag in question.tags:
            tag_count[tag.name] += 1
    return {
        "total": len(questions),
        "ai_generated": len([q for q in questions if q.ai_generated]),
        "with_source": len([q for q in questions if jloads(q.source_chunk_ids, [])]),
        "types": [{"type": t, "count": c} for t, c in type_count.items()],
        "difficulties": [{"difficulty": d, "count": c} for d, c in sorted(diff_count.items())],
        "tags": [{"name": name, "count": count} for name, count in tag_count.most_common(12)],
    }
