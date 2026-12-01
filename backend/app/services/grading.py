import json
import re
from typing import Any, List, Optional, Tuple

from ..models import Attempt, AttemptAnswer, Question
from ..rag.embedder import tokenize
from ..utils import clamp
from .llm import LLMError, extract_json, llm_service


def _normalize(text: Any) -> str:
    value = str(text or "").strip().lower()
    value = re.sub(r"\s+", "", value)
    value = value.replace("，", ",").replace("。", ".").replace("、", ",")
    value = value.replace("（", "(").replace("）", ")")
    return value


def _as_list(value: Any) -> List[str]:
    if value is None:
        return []
    if isinstance(value, list):
        return [str(v).strip() for v in value if str(v).strip()]
    if isinstance(value, tuple):
        return [str(v).strip() for v in value if str(v).strip()]
    text = str(value).strip()
    if not text:
        return []
    try:
        parsed = json.loads(text)
        if isinstance(parsed, list):
            return [str(v).strip() for v in parsed if str(v).strip()]
    except (ValueError, TypeError):
        pass
    return [text]


def _truth(value: str) -> str:
    text = _normalize(value)
    if text in {"正确", "对", "true", "t", "yes", "是", "√", "a"}:
        return "正确"
    if text in {"错误", "错", "false", "f", "no", "否", "×", "b"}:
        return "错误"
    return "正确" if "正确" in text or "对" in text else "错误"


def grade_objective(question: Question, value: Any, max_score: float) -> Tuple[float, bool, str]:
    correct = _as_list(_load_json(question.answer))
    given = _as_list(value)

    if question.type == "single":
        if not given:
            return 0, True, "未作答"
        ok = _normalize(given[0])[:1] == _normalize(correct[0])[:1] if correct else False
        return (max_score if ok else 0), True, "回答正确" if ok else f"正确答案：{correct[0] if correct else ''}"

    if question.type == "multiple":
        if not given:
            return 0, True, "未作答"
        given_set = {_normalize(item)[:1] for item in given}
        correct_set = {_normalize(item)[:1] for item in correct}
        ok = given_set == correct_set
        if ok:
            return max_score, True, "回答正确"
        missing = sorted(correct_set - given_set)
        extra = sorted(given_set - correct_set)
        tips = []
        if missing:
            tips.append("漏选 " + "、".join(missing))
        if extra:
            tips.append("错选 " + "、".join(extra))
        return 0, True, "；".join(tips) + f"；正确答案：{''.join(sorted(correct_set))}"

    if question.type == "judge":
        if not given:
            return 0, True, "未作答"
        ok = _truth(given[0]) == _truth(correct[0]) if correct else False
        return (max_score if ok else 0), True, "回答正确" if ok else f"正确答案：{correct[0] if correct else ''}"

    if question.type == "fill":
        if not given:
            return 0, True, "未作答"
        if len(correct) == 0:
            return 0, True, "参考答案缺失"
        student = given if len(given) > 1 else re.split(r"[|｜]", given[0])
        total = len(correct)
        right = 0
        details = []
        for index, ref in enumerate(correct):
            answer = student[index].strip() if index < len(student) else ""
            alternatives = [a.strip() for a in re.split(r"[|｜]|或", ref) if a.strip()]
            ok = any(_normalize(answer) == _normalize(alt) for alt in alternatives) if answer else False
            if ok:
                right += 1
            else:
                details.append(f"第{index + 1}空应为“{alternatives[0] if alternatives else ref}”")
        score = round(max_score * right / total, 2)
        feedback = "全部正确" if right == total else "；".join(details)
        return score, True, feedback

    return 0, False, ""


def _load_json(value: Optional[str]) -> Any:
    if not value:
        return []
    try:
        return json.loads(value)
    except (ValueError, TypeError):
        return value


def _keyword_grade(question: Question, student_answer: str, max_score: float) -> Tuple[float, str]:
    reference = "；".join(_as_list(_load_json(question.answer)))
    if not reference:
        reference = question.explanation or ""
    ref_tokens = set(tokenize(reference))
    stu_tokens = set(tokenize(student_answer))
    if not ref_tokens:
        return 0, "缺少参考答案，无法自动评分"
    if not stu_tokens:
        return 0, "未作答"
    covered = ref_tokens & stu_tokens
    coverage = len(covered) / max(1, len(ref_tokens))
    score = round(max_score * clamp(coverage * 1.5, 0, 1), 2)
    feedback = (
        f"离线关键词匹配：覆盖参考要点约 {int(coverage * 100)}%，"
        f"建议对照参考答案补充关键概念。评分仅供参考，教师可手动调整。"
    )
    return score, feedback


def ai_grade_short(question: Question, student_answer: str, max_score: float) -> Tuple[float, str, bool]:
    """简答题辅助评阅。返回 (得分, 评语, 是否为大模型评分)。"""
    reference = "；".join(_as_list(_load_json(question.answer))) or question.explanation or ""
    if not student_answer.strip():
        return 0, "未作答", False

    if not llm_service.enabled:
        score, feedback = _keyword_grade(question, student_answer, max_score)
        return score, feedback, False

    prompt = f"""你是一名严谨的高校课程阅卷教师，请依据参考答案评阅学生的主观题作答。

【题目】
{question.stem}

【参考答案】
{reference}

【学生答案】
{student_answer}

【满分】
{max_score} 分

评分要求：
1. 按要点给分，允许同义表达和不同表述顺序，不因字数少而直接扣分。
2. 学生答案与参考答案矛盾、缺少核心要点时相应扣分；不要因为“没有写到参考答案的原话”就扣分。
3. 分数范围 0 到 {max_score}，可保留 0.5 分。
4. 评语要具体指出得分要点与改进建议，控制在 120 字以内。

严格返回 JSON：{{"score": 0, "feedback": "评语"}}"""
    try:
        content = llm_service.chat(
            [
                {"role": "system", "content": "你是严格但公正的课程阅卷教师，只输出 JSON。"},
                {"role": "user", "content": prompt},
            ],
            temperature=0.2,
            max_tokens=600,
        )
        data = extract_json(content)
        score = float(data.get("score", 0))
        score = round(clamp(score, 0, max_score), 2)
        feedback = str(data.get("feedback") or "").strip() or "AI 已完成评阅。"
        return score, feedback, True
    except (LLMError, ValueError, TypeError) as exc:
        score, feedback = _keyword_grade(question, student_answer, max_score)
        return score, f"AI 评阅失败（{exc}），已使用离线关键词评分。{feedback}", False


def update_attempt_totals(attempt: Attempt, question_types: Optional[dict] = None) -> None:
    question_types = question_types or {}
    objective = 0.0
    subjective = 0.0
    all_graded = True
    for answer in attempt.answers:
        if answer.score is not None:
            qtype = question_types.get(answer.question_id)
            if not qtype:
                question = getattr(answer, "question", None)
                qtype = question.type if question else ""
            if qtype == "short":
                subjective += answer.score
            else:
                objective += answer.score
        if not answer.graded:
            all_graded = False
    attempt.objective_score = round(objective, 2)
    attempt.subjective_score = round(subjective, 2)
    attempt.score = round(objective + subjective, 2)
    if attempt.status in ("submitted", "graded"):
        attempt.status = "graded" if all_graded else "submitted"


def grade_answer(question: Question, value: Any, max_score: float, allow_ai: bool = False) -> dict:
    if question.type != "short":
        score, graded, feedback = grade_objective(question, value, max_score)
        return {"score": score, "graded": graded, "feedback": feedback}

    student_answer = "；".join(_as_list(value))
    if not allow_ai:
        return {"score": 0, "graded": False, "feedback": ""}
    score, feedback, by_llm = ai_grade_short(question, student_answer, max_score)
    return {"score": score, "graded": True, "feedback": feedback}
