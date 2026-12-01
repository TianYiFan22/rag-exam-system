import json
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..database import get_db
from ..deps import get_current_user, require_student, require_teacher
from ..models import Attempt, AttemptAnswer, Exam, Paper, PaperQuestion, Question, User
from ..schemas import ExamIn, ExamUpdateIn, GradeIn, SaveAnswersIn
from ..services.grading import grade_answer, update_attempt_totals
from ..utils import exam_dict, jloads, parse_dt, question_dict, to_iso

router = APIRouter(prefix="/api/exams", tags=["考试"])
attempt_router = APIRouter(prefix="/api/attempts", tags=["答题"])


def _get_exam(db: Session, exam_id: int) -> Exam:
    exam = db.get(Exam, exam_id)
    if not exam:
        raise HTTPException(status_code=404, detail="考试不存在")
    return exam


def _paper_items(db: Session, paper_id: int):
    return (
        db.query(PaperQuestion, Question)
        .join(Question, PaperQuestion.question_id == Question.id)
        .filter(PaperQuestion.paper_id == paper_id)
        .order_by(PaperQuestion.seq, PaperQuestion.id)
        .all()
    )


def _decode_answer(value: Optional[str]):
    if value is None:
        return None
    try:
        return json.loads(value)
    except (ValueError, TypeError):
        return value


def _deadline(attempt: Attempt, exam: Exam) -> datetime:
    deadline = attempt.started_at + timedelta(minutes=max(1, exam.duration_min or 60))
    if exam.end_at and exam.end_at < deadline:
        deadline = exam.end_at
    return deadline


def _remaining(attempt: Attempt, exam: Exam) -> int:
    if attempt.status != "in_progress":
        return 0
    seconds = int((_deadline(attempt, exam) - datetime.now()).total_seconds())
    return max(0, seconds)


def _finalize(db: Session, attempt: Attempt, allow_ai: bool = False) -> None:
    exam = attempt.exam
    items = _paper_items(db, exam.paper_id)
    question_types = {question.id: question.type for _, question in items}
    existing = {answer.question_id: answer for answer in attempt.answers}
    for paper_item, question in items:
        answer = existing.get(question.id)
        if not answer:
            answer = AttemptAnswer(
                attempt_id=attempt.id,
                question=question,
                answer=json.dumps("", ensure_ascii=False),
                max_score=paper_item.score,
            )
            db.add(answer)
            attempt.answers.append(answer)
        answer.max_score = paper_item.score
        value = _decode_answer(answer.answer)
        if question.type == "short":
            if allow_ai:
                result = grade_answer(question, value, paper_item.score, allow_ai=True)
                answer.score = result["score"]
                answer.graded = result["graded"]
                answer.feedback = result["feedback"]
            elif answer.score is None:
                answer.score = 0
                answer.graded = False
        else:
            result = grade_answer(question, value, paper_item.score)
            answer.score = result["score"]
            answer.graded = result["graded"]
            answer.feedback = result["feedback"]
    if attempt.submitted_at is None:
        attempt.submitted_at = datetime.now()
    if attempt.status == "in_progress":
        attempt.status = "submitted"
    update_attempt_totals(attempt, question_types)
    if attempt.status == "graded":
        attempt.graded_at = datetime.now()
    db.commit()
    db.refresh(attempt)


def _attempt_items(db: Session, attempt: Attempt, exam: Exam, include_answer: bool = True) -> list:
    items = []
    answers = {answer.question_id: answer for answer in attempt.answers}
    for idx, (paper_item, question) in enumerate(_paper_items(db, exam.paper_id), start=1):
        answer = answers.get(question.id)
        data = {
            "question": question_dict(question, with_answer=include_answer),
            "score": paper_item.score,
            "seq": paper_item.seq or idx,
            "student_answer": _decode_answer(answer.answer) if answer else None,
            "earned_score": answer.score if answer else None,
            "graded": bool(answer.graded) if answer else False,
            "feedback": answer.feedback if answer else "",
        }
        items.append(data)
    return items


def _student_questions(db: Session, exam: Exam) -> list:
    rows = _paper_items(db, exam.paper_id)
    return [
        {
            "question_id": question.id,
            "seq": paper_item.seq,
            "type": question.type,
            "stem": question.stem,
            "options": jloads(question.options, []),
            "score": paper_item.score,
        }
        for paper_item, question in rows
    ]


def _result_payload(db: Session, attempt: Attempt, include_correct: bool = True) -> dict:
    exam = attempt.exam
    items = _attempt_items(db, attempt, exam, include_answer=include_correct)
    total_score = exam.paper.total_score if exam.paper else 0
    answered = sum(1 for item in items if item["student_answer"] not in (None, "", []))
    correct = sum(1 for item in items if item["graded"] and (item["earned_score"] or 0) >= item["score"])
    return {
        "attempt": {
            "id": attempt.id,
            "status": attempt.status,
            "score": attempt.score,
            "objective_score": attempt.objective_score,
            "subjective_score": attempt.subjective_score,
            "started_at": to_iso(attempt.started_at),
            "submitted_at": to_iso(attempt.submitted_at),
            "graded_at": to_iso(attempt.graded_at),
            "student_id": attempt.student_id,
            "student_name": attempt.student.name if attempt.student else "",
        },
        "exam": exam_dict(exam, db),
        "total_score": total_score,
        "score_percent": round(attempt.score / total_score * 100, 1) if total_score else 0,
        "answered_count": answered,
        "question_count": len(items),
        "correct_count": correct,
        "items": items,
    }


# ---------------------------------------------------------------------------
# 考试管理
# ---------------------------------------------------------------------------

@router.get("")
def list_exams(
    course_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    query = db.query(Exam)
    if course_id:
        query = query.filter(Exam.course_id == course_id)
    if user.role == "student":
        query = query.filter(Exam.status == "published")
    exams = query.order_by(Exam.id.desc()).all()
    return {"items": [exam_dict(exam, db, user_id=user.id) for exam in exams]}


@router.get("/my")
def my_exams(
    course_id: Optional[int] = None,
    db: Session = Depends(get_db),
    user: User = Depends(require_student),
):
    attempt_exam_ids = [
        row[0]
        for row in db.query(Attempt.exam_id).filter(Attempt.student_id == user.id).all()
    ]
    query = db.query(Exam).filter(
        or_(Exam.status == "published", Exam.id.in_(attempt_exam_ids))
    )
    if course_id:
        query = query.filter(Exam.course_id == course_id)
    exams = query.order_by(Exam.id.desc()).all()
    now = datetime.now()
    items = []
    for exam in exams:
        data = exam_dict(exam, db, user_id=user.id)
        attempt = data.get("my_attempt")
        if exam.start_at and now < exam.start_at:
            state = "upcoming"
        elif exam.end_at and now > exam.end_at and not attempt:
            state = "expired"
        elif attempt:
            state = attempt["status"]
        else:
            state = "not_started"
        data["state"] = state
        items.append(data)
    return {"items": items}


@router.post("")
def create_exam(
    payload: ExamIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_teacher),
):
    paper = db.get(Paper, payload.paper_id)
    if not paper:
        raise HTTPException(status_code=404, detail="试卷不存在")
    start_at = parse_dt(payload.start_at)
    end_at = parse_dt(payload.end_at)
    if start_at and end_at and end_at <= start_at:
        raise HTTPException(status_code=400, detail="结束时间必须晚于开始时间")
    status = payload.status if payload.status in ("draft", "published", "closed") else "published"
    exam = Exam(
        paper_id=paper.id,
        course_id=paper.course_id,
        title=payload.title.strip() or paper.title,
        description=payload.description.strip(),
        start_at=start_at,
        end_at=end_at,
        duration_min=max(1, int(payload.duration_min or paper.duration_min)),
        status=status,
        created_by=user.id,
    )
    db.add(exam)
    db.commit()
    db.refresh(exam)
    return exam_dict(exam, db)


@router.get("/{exam_id}")
def get_exam(
    exam_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    exam = _get_exam(db, exam_id)
    if user.role == "teacher":
        data = exam_dict(exam, db, detailed=True)
        data["paper"] = {
            "id": exam.paper.id,
            "title": exam.paper.title,
            "total_score": exam.paper.total_score,
            "pass_score": exam.paper.pass_score,
            "duration_min": exam.paper.duration_min,
        }
        data["questions"] = _student_questions(db, exam)
        return data
    return exam_dict(exam, db, user_id=user.id)


@router.put("/{exam_id}")
def update_exam(
    exam_id: int,
    payload: ExamUpdateIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    exam = _get_exam(db, exam_id)
    if payload.title is not None:
        exam.title = payload.title.strip() or exam.title
    if payload.description is not None:
        exam.description = payload.description.strip()
    if payload.start_at is not None:
        exam.start_at = parse_dt(payload.start_at)
    if payload.end_at is not None:
        exam.end_at = parse_dt(payload.end_at)
    if payload.duration_min is not None:
        exam.duration_min = max(1, int(payload.duration_min))
    if payload.status in ("draft", "published", "closed"):
        exam.status = payload.status
    if exam.start_at and exam.end_at and exam.end_at <= exam.start_at:
        raise HTTPException(status_code=400, detail="结束时间必须晚于开始时间")
    db.commit()
    db.refresh(exam)
    return exam_dict(exam, db, detailed=True)


@router.delete("/{exam_id}")
def delete_exam(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    exam = _get_exam(db, exam_id)
    db.delete(exam)
    db.commit()
    return {"message": "已删除考试"}


@router.get("/{exam_id}/attempts")
def exam_attempts(
    exam_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    exam = _get_exam(db, exam_id)
    return exam_dict(exam, db, detailed=True)


@router.post("/{exam_id}/start")
def start_exam(
    exam_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_student),
):
    exam = _get_exam(db, exam_id)
    if exam.status != "published":
        raise HTTPException(status_code=400, detail="该考试暂未发布或已关闭")
    now = datetime.now()
    if exam.start_at and now < exam.start_at:
        raise HTTPException(status_code=400, detail="考试尚未开始")
    if exam.end_at and now > exam.end_at:
        raise HTTPException(status_code=400, detail="考试已结束")

    attempt = (
        db.query(Attempt)
        .filter(Attempt.exam_id == exam.id, Attempt.student_id == user.id)
        .first()
    )
    if attempt:
        if attempt.status in ("submitted", "graded"):
            raise HTTPException(status_code=400, detail="你已完成该考试，请查看成绩")
        return {"attempt_id": attempt.id, "resumed": True}
    if not exam.paper or not exam.paper.items:
        raise HTTPException(status_code=400, detail="试卷没有题目，无法开始考试")
    attempt = Attempt(exam_id=exam.id, student_id=user.id, status="in_progress", started_at=now)
    db.add(attempt)
    db.commit()
    db.refresh(attempt)
    return {"attempt_id": attempt.id, "resumed": False}


# ---------------------------------------------------------------------------
# 学生答题
# ---------------------------------------------------------------------------

@attempt_router.get("/{attempt_id}")
def get_attempt(
    attempt_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="答题记录不存在")
    if attempt.student_id != user.id and user.role != "teacher":
        raise HTTPException(status_code=403, detail="无权访问该答题记录")
    exam = attempt.exam
    saved = {answer.question_id: _decode_answer(answer.answer) for answer in attempt.answers}
    return {
        "attempt": {
            "id": attempt.id,
            "status": attempt.status,
            "started_at": to_iso(attempt.started_at),
            "submitted_at": to_iso(attempt.submitted_at),
        },
        "exam": exam_dict(exam, db, user_id=user.id),
        "questions": _student_questions(db, exam),
        "saved": saved,
        "remaining_seconds": _remaining(attempt, exam),
        "server_time": to_iso(datetime.now()),
    }


@attempt_router.put("/{attempt_id}/answers")
def save_answers(
    attempt_id: int,
    payload: SaveAnswersIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_student),
):
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="答题记录不存在")
    if attempt.student_id != user.id:
        raise HTTPException(status_code=403, detail="无权操作该答题记录")
    if attempt.status != "in_progress":
        raise HTTPException(status_code=400, detail="考试已提交，不能再修改答案")
    exam = attempt.exam
    if _remaining(attempt, exam) <= 0:
        raise HTTPException(status_code=400, detail="答题时间已结束，请提交试卷")

    valid_questions = {row[1].id: row[0] for row in _paper_items(db, exam.paper_id)}
    existing = {answer.question_id: answer for answer in attempt.answers}
    for item in payload.answers:
        if item.question_id not in valid_questions:
            continue
        answer = existing.get(item.question_id)
        if not answer:
            answer = AttemptAnswer(
                attempt_id=attempt.id,
                question_id=item.question_id,
                max_score=valid_questions[item.question_id].score,
            )
            db.add(answer)
            attempt.answers.append(answer)
        answer.answer = json.dumps(item.answer if item.answer is not None else "", ensure_ascii=False)
    db.commit()
    return {"message": "已保存", "saved_at": to_iso(datetime.now()), "remaining_seconds": _remaining(attempt, exam)}


@attempt_router.post("/{attempt_id}/submit")
def submit_attempt(
    attempt_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_student),
):
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="答题记录不存在")
    if attempt.student_id != user.id:
        raise HTTPException(status_code=403, detail="无权操作该答题记录")
    if attempt.status != "in_progress":
        return _result_payload(db, attempt)
    _finalize(db, attempt)
    return _result_payload(db, attempt)


@attempt_router.get("/{attempt_id}/result")
def attempt_result(
    attempt_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="答题记录不存在")
    if attempt.student_id != user.id and user.role != "teacher":
        raise HTTPException(status_code=403, detail="无权查看该答题记录")
    if attempt.status == "in_progress":
        raise HTTPException(status_code=400, detail="试卷尚未提交")
    return _result_payload(db, attempt)


# ---------------------------------------------------------------------------
# 教师阅卷
# ---------------------------------------------------------------------------

@attempt_router.get("/{attempt_id}/detail")
def attempt_detail(
    attempt_id: int,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="答题记录不存在")
    data = _result_payload(db, attempt)
    data["exam"] = exam_dict(attempt.exam, db, detailed=True)
    return data


@attempt_router.post("/{attempt_id}/ai-grade")
def ai_grade(
    attempt_id: int,
    force: bool = Query(False),
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="答题记录不存在")
    if attempt.status == "in_progress":
        raise HTTPException(status_code=400, detail="学生尚未提交试卷")
    items = {row[1].id: row for row in _paper_items(db, attempt.exam.paper_id)}
    question_types = {question_id: row[1].type for question_id, row in items.items()}
    for answer in attempt.answers:
        question = answer.question
        if not question or question.type != "short":
            continue
        if answer.graded and not force:
            continue
        value = _decode_answer(answer.answer)
        result = grade_answer(question, value, answer.max_score, allow_ai=True)
        answer.score = result["score"]
        answer.graded = True
        answer.feedback = result["feedback"]
    update_attempt_totals(attempt, question_types)
    attempt.graded_at = datetime.now()
    db.commit()
    db.refresh(attempt)
    return _result_payload(db, attempt)


@attempt_router.post("/{attempt_id}/grade")
def manual_grade(
    attempt_id: int,
    payload: GradeIn,
    db: Session = Depends(get_db),
    _: User = Depends(require_teacher),
):
    attempt = db.get(Attempt, attempt_id)
    if not attempt:
        raise HTTPException(status_code=404, detail="答题记录不存在")
    if attempt.status == "in_progress":
        raise HTTPException(status_code=400, detail="学生尚未提交试卷")
    answers = {answer.question_id: answer for answer in attempt.answers}
    question_types = {
        question.id: question.type for _, question in _paper_items(db, attempt.exam.paper_id)
    }
    for item in payload.items:
        answer = answers.get(item.question_id)
        if not answer:
            continue
        score = max(0.0, min(float(item.score), float(answer.max_score or 0)))
        answer.score = round(score, 2)
        answer.graded = True
        answer.feedback = item.feedback.strip()
    update_attempt_totals(attempt, question_types)
    attempt.graded_at = datetime.now()
    db.commit()
    db.refresh(attempt)
    return _result_payload(db, attempt)
