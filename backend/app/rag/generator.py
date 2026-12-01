import random
import re
from collections import Counter
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from ..models import Course
from ..rag.store import search_chunks
from ..rag.embedder import tokenize
from ..services.llm import LLMError, extract_json, llm_service
from ..utils import clamp

TYPE_LABELS = {
    "single": "单选题",
    "multiple": "多选题",
    "judge": "判断题",
    "fill": "填空题",
    "short": "简答题",
}
VALID_TYPES = set(TYPE_LABELS)

TYPE_ALIASES = {
    "single": "single",
    "单选": "single",
    "单选题": "single",
    "choice": "single",
    "multiple": "multiple",
    "多选": "multiple",
    "多选题": "multiple",
    "judge": "judge",
    "判断": "judge",
    "判断题": "judge",
    "fill": "fill",
    "填空": "fill",
    "填空题": "fill",
    "short": "short",
    "简答": "short",
    "简答题": "short",
    "问答": "short",
}

BAD_TERMS = {
    "我们",
    "他们",
    "可以",
    "这种",
    "这些",
    "这个",
    "如果",
    "因为",
    "所以",
    "但是",
    "以及",
    "例如",
    "主要",
    "通常",
    "一般",
    "一个",
    "一种",
    "进行",
    "通过",
    "具有",
    "包括",
    "属于",
    "是指",
    "需要",
}


class GenerationError(Exception):
    pass


def generate_questions(
    db: Session,
    course: Course,
    topic: str,
    counts: Dict[str, int],
    difficulty: Optional[int] = None,
    document_ids: Optional[List[int]] = None,
    tags: Optional[List[str]] = None,
    top_k: int = 8,
) -> dict:
    tags = tags or []
    normalized = {}
    for qtype, count in (counts or {}).items():
        key = TYPE_ALIASES.get(str(qtype).strip(), str(qtype).strip())
        if key in VALID_TYPES:
            try:
                value = int(count)
            except (TypeError, ValueError):
                continue
            if value > 0:
                normalized[key] = min(value, 8)
    if not normalized:
        raise GenerationError("请至少选择一种题型并设置数量")
    total = sum(normalized.values())
    if total > 20:
        raise GenerationError("单次最多生成 20 道题")

    query = " ".join([topic.strip()] + [str(t).strip() for t in tags if str(t).strip()])
    if not query.strip():
        raise GenerationError("请输入知识点或主题")
    results = search_chunks(
        course.id,
        query,
        db,
        top_k=max(top_k, min(14, total * 2)),
        document_ids=document_ids,
    )
    if not results:
        raise GenerationError("知识库中没有检索到相关内容，请先上传课件或更换知识点")

    desired_difficulty = int(difficulty) if difficulty else 3
    engine = "offline"
    notice = ""
    questions: List[dict] = []

    if llm_service.enabled:
        try:
            raw = _llm_generate(results, topic, normalized, desired_difficulty, tags)
            questions = _sanitize_questions(raw, results, desired_difficulty, topic, tags)
            if questions:
                engine = "llm"
            else:
                raise LLMError("模型未返回可用题目")
        except LLMError as exc:
            notice = f"大模型生成失败，已自动切换离线规则引擎：{exc}"
            questions = []
    else:
        notice = (
            "当前未配置 LLM_API_KEY，已使用离线规则引擎基于检索原文生成示例题。"
            "在 backend/.env 中配置大模型后，可获得更自然、更高质量的 AI 试题。"
        )

    if not questions:
        questions = _offline_generate(results, topic, normalized, desired_difficulty, tags)
        engine = "offline"

    if not questions:
        raise GenerationError("检索到的原文不足以生成题目，请尝试更换知识点或上传更完整的课件")

    return {
        "engine": engine,
        "notice": notice,
        "topic": topic,
        "retrieval_count": len(results),
        "context": results,
        "questions": questions,
    }


# ---------------------------------------------------------------------------
# 大模型生成
# ---------------------------------------------------------------------------

def _context_text(results: List[dict]) -> str:
    blocks = []
    for i, item in enumerate(results, start=1):
        page = f"第 {item['page']} 页" if item.get("page") else "页码未知"
        content = item["content"].strip()
        if len(content) > 900:
            content = content[:900] + "…"
        blocks.append(
            f"[片段{i}] chunk_id={item['chunk_id']} 文档={item['document']} {page}\n{content}"
        )
    return "\n\n".join(blocks)


def _llm_generate(
    results: List[dict],
    topic: str,
    counts: Dict[str, int],
    difficulty: int,
    tags: List[str],
) -> List[dict]:
    requirement = "、".join(
        f"{TYPE_LABELS[qtype]} {count} 道" for qtype, count in counts.items()
    )
    total = sum(counts.values())
    system = (
        "你是一名严谨的高校课程命题专家。你必须【严格依据】给定的课件原文片段命题，"
        "不得引入课件之外的事实，不得编造数据、人物或结论。"
        "如果原文信息不足以支撑某道题，就换一个角度命题，绝不允许凭空想象。"
        "所有题目必须返回合法 JSON，不要输出 Markdown 代码块以外的解释。"
    )
    user = f"""请基于下面的课件原文，为知识点“{topic}”生成 {total} 道试题。

资料片段：
{_context_text(results)}

命题要求：
1. 题型与数量：{requirement}
2. 难度：{difficulty}/5（1 最易，5 最难），所有题目难度接近该值。
3. 单选题必须 4 个选项，有且只有 1 个正确答案；多选题 4 个选项，至少 2 个正确答案；判断题选项固定为 ["正确", "错误"]；填空题答案为一个专业术语；简答题给出参考答案要点。
4. 题干应完整、无歧义，不能出现“如图所示”“见第几页”等依赖版面的表述。
5. explanation 用 1-3 句话说明答案依据；source_chunk_ids 必须填写实际引用的 chunk_id（可多个），严禁填写片段序号。
6. 结合知识点给出 1-3 个简短标签，写入 knowledge_point。

严格返回如下 JSON（不要输出任何其它文字）：
{{
  "questions": [
    {{
      "type": "single",
      "stem": "题干",
      "options": ["选项A", "选项B", "选项C", "选项D"],
      "answer": ["A"],
      "explanation": "答案依据",
      "difficulty": {difficulty},
      "knowledge_point": "知识点名称",
      "source_chunk_ids": [1]
    }}
  ]
}}

type 只能取 single / multiple / judge / fill / short；选择题 answer 用字母数组，判断题 answer 为 ["正确"] 或 ["错误"]，填空题/简答题 answer 为字符串数组。"""
    content = llm_service.chat(
        [
            {"role": "system", "content": system},
            {"role": "user", "content": user},
        ],
        temperature=0.35,
        max_tokens=4200,
    )
    data = extract_json(content)
    if isinstance(data, dict):
        items = data.get("questions") or data.get("data") or []
    elif isinstance(data, list):
        items = data
    else:
        items = []
    if not isinstance(items, list):
        raise LLMError("模型返回的 questions 不是数组")
    return [item for item in items if isinstance(item, dict)]


def _strip_option_prefix(text: str) -> str:
    return re.sub(r"^\s*[A-Ha-h]\s*[\.\、\)）:：]\s*", "", str(text)).strip()


def _normalize_truth(value: Any) -> str:
    text = str(value).strip().lower()
    if text in {"正确", "对", "true", "t", "yes", "是", "√", "a"}:
        return "正确"
    if text in {"错误", "错", "false", "f", "no", "否", "×", "b"}:
        return "错误"
    return "正确" if "正确" in text or "对" in text else "错误"


def _answer_letters(answer: Any, options: List[str]) -> List[str]:
    if answer is None:
        return []
    tokens: List[Any] = []
    if isinstance(answer, (list, tuple, set)):
        tokens = list(answer)
    elif isinstance(answer, dict):
        tokens = list(answer.values())
    else:
        text = str(answer).strip()
        if not text:
            return []
        tokens = [t for t in re.split(r"[,，、;；\s]+", text) if t]
    letters: List[str] = []
    for token in tokens:
        text = str(token).strip()
        match = re.match(r"^([A-Ha-h])\s*[\.\、\)）:：]?\s*$", text)
        if match:
            letters.append(match.group(1).upper())
            continue
        if text.isdigit():
            index = int(text)
            if 0 <= index < len(options):
                letters.append(chr(65 + index))
            elif 1 <= index <= len(options):
                letters.append(chr(64 + index))
            continue
        for idx, option in enumerate(options):
            normalized = _strip_option_prefix(option)
            if text == normalized or (len(text) >= 4 and (text in option or option in text)):
                letters.append(chr(65 + idx))
                break
    ordered = []
    for letter in letters:
        if letter not in ordered:
            ordered.append(letter)
    return ordered


def _source_ids(raw: Any, valid_ids: List[int], results: List[dict]) -> List[int]:
    if raw is None:
        return []
    values = raw if isinstance(raw, (list, tuple)) else [raw]
    ids: List[int] = []
    for value in values:
        text = str(value)
        match = re.search(r"\d+", text)
        if not match:
            continue
        number = int(match.group())
        if number in valid_ids:
            ids.append(number)
        elif re.search(r"片段|来源|source", text, re.IGNORECASE) and 1 <= number <= len(results):
            ids.append(results[number - 1]["chunk_id"])
    return list(dict.fromkeys(ids))


def _sanitize_questions(
    raw_items: List[dict],
    results: List[dict],
    difficulty: int,
    topic: str,
    tags: List[str],
) -> List[dict]:
    valid_ids = [item["chunk_id"] for item in results]
    ctx_by_id = {item["chunk_id"]: item for item in results}
    cleaned: List[dict] = []
    seen = set()

    for raw in raw_items:
        qtype = TYPE_ALIASES.get(str(raw.get("type", "")).strip().lower(), "")
        if not qtype:
            qtype = TYPE_ALIASES.get(str(raw.get("type", "")).strip(), "")
        if qtype not in VALID_TYPES:
            continue
        stem = str(raw.get("stem") or raw.get("question") or "").strip()
        if len(stem) < 5:
            continue

        options: List[str] = []
        raw_options = raw.get("options") or []
        if isinstance(raw_options, dict):
            raw_options = [raw_options[key] for key in sorted(raw_options.keys())]
        if isinstance(raw_options, list):
            options = [_strip_option_prefix(o) for o in raw_options if str(o).strip()]

        answer = raw.get("answer")
        if qtype in ("single", "multiple"):
            if len(options) < 2:
                continue
            if qtype == "single" and len(options) < 3:
                continue
            letters = _answer_letters(answer, options)
            if qtype == "single":
                if len(letters) != 1:
                    continue
                answer_value = [letters[0]]
            else:
                if len(letters) < 2:
                    continue
                answer_value = sorted(letters)
        elif qtype == "judge":
            options = ["正确", "错误"]
            raw_answer = answer
            if isinstance(raw_answer, (list, tuple)):
                raw_answer = raw_answer[0] if raw_answer else ""
            answer_value = [_normalize_truth(raw_answer)]
        elif qtype == "fill":
            options = []
            if isinstance(answer, (list, tuple)):
                answer_value = [str(a).strip() for a in answer if str(a).strip()]
            else:
                answer_value = [str(answer).strip()] if str(answer or "").strip() else []
            if not answer_value:
                continue
        else:  # short
            options = []
            if isinstance(answer, (list, tuple)):
                answer_value = [str(a).strip() for a in answer if str(a).strip()]
            else:
                answer_value = [str(answer).strip()] if str(answer or "").strip() else []
            if not answer_value:
                answer_value = ["参考答案见课件原文，按要点给分。"]

        key = (qtype, stem)
        if key in seen:
            continue
        seen.add(key)

        source_ids = _source_ids(raw.get("source_chunk_ids") or raw.get("sources"), valid_ids, results)
        if not source_ids:
            source_ids = [results[0]["chunk_id"]]
        sources = [ctx_by_id[sid] for sid in source_ids if sid in ctx_by_id]
        source_note = "；".join(
            f"{s['document']}" + (f" 第{s['page']}页" if s.get("page") else "")
            for s in sources[:3]
        )
        knowledge_point = str(raw.get("knowledge_point") or raw.get("knowledge") or "").strip()
        suggested = []
        for tag in [topic, knowledge_point] + tags:
            tag = str(tag).strip()
            if tag and tag not in suggested:
                suggested.append(tag)

        cleaned.append(
            {
                "type": qtype,
                "stem": stem,
                "options": options,
                "answer": answer_value,
                "explanation": str(raw.get("explanation") or "").strip(),
                "difficulty": int(clamp(int(raw.get("difficulty") or difficulty), 1, 5)),
                "source_chunk_ids": source_ids,
                "source_note": source_note,
                "knowledge_point": knowledge_point or topic,
                "suggested_tags": suggested,
            }
        )
    return cleaned


# ---------------------------------------------------------------------------
# 离线规则引擎（未配置大模型时的兜底，完全基于检索原文）
# ---------------------------------------------------------------------------

def _extract_terms(text: str) -> List[str]:
    text = text.replace("\n", " ")
    weights: Counter = Counter()
    for match in re.finditer(r"(?<![A-Za-z0-9\-/])[A-Za-z][A-Za-z0-9\-/]{1,20}(?![A-Za-z0-9\-/])", text):
        term = match.group().strip("/")
        if len(term) >= 2:
            weights[term] += 3
    for match in re.finditer(
        r"([\u4e00-\u9fa5]{2,12})(?=是指|指的是|是一种|是|称为|叫做|包括|负责|用于|属于)",
        text,
    ):
        term = match.group(1)
        for prefix in ("它", "其", "该", "这种", "这些", "我们", "所谓", "通常", "一般", "主要"):
            if term.startswith(prefix) and len(term) > len(prefix) + 1:
                term = term[len(prefix) :]
        weights[term] += 2
    for match in re.finditer(r"[“「]([^”」]{2,12})[”」]", text):
        weights[match.group(1)] += 3

    terms = []
    for term, weight in weights.most_common(80):
        term = term.strip("，。；：、（）()[]【】 ")
        if not (2 <= len(term) <= 12):
            continue
        if term in BAD_TERMS:
            continue
        if any(ch in term for ch in "，。；：、！？的和与及或了着过"):
            continue
        if term.isdigit():
            continue
        terms.append(term)
    return terms


def _collect_sentences(results: List[dict], terms: List[str], topic: str) -> List[dict]:
    sentences = []
    seen = set()
    topic_tokens = set(tokenize(topic))
    for rank, item in enumerate(results):
        text = item["content"].replace("\n", " ")
        for sentence in re.split(r"(?<=[。！？；!?;])", text):
            sentence = sentence.strip(" \t\r#")
            sentence = re.sub(r"^[一二三四五六七八九十]+[、.．]\s*", "", sentence).strip()
            if not (22 <= len(sentence) <= 180):
                continue
            if sentence in seen:
                continue
            inside = [term for term in terms if term in sentence]
            if not inside:
                continue
            seen.add(sentence)
            score = len(topic_tokens & set(tokenize(sentence)))
            sentences.append(
                {
                    "text": sentence,
                    "chunk": item,
                    "terms": inside,
                    "score": score,
                    "rank": rank,
                }
            )
    sentences.sort(key=lambda x: (-x["score"], x["rank"]))
    return sentences


def _make_false(sentence: str, terms: List[str], all_terms: List[str]) -> Optional[str]:
    inside = [term for term in terms if term in sentence]
    outside = [term for term in all_terms if term not in sentence]
    if inside and outside:
        source = max(inside, key=len)
        target = random.choice(outside[:20])
        changed = sentence.replace(source, target, 1)
        if changed != sentence:
            return changed
    for pattern, replacement in (
        ("是", "不是"),
        ("可以", "不能"),
        ("支持", "不支持"),
        ("属于", "不属于"),
        ("提供", "不提供"),
    ):
        if pattern in sentence:
            changed = sentence.replace(pattern, replacement, 1)
            if changed != sentence:
                return changed
    return None


def _option_letter(index: int) -> str:
    return chr(65 + index)


def _offline_generate(
    results: List[dict],
    topic: str,
    counts: Dict[str, int],
    difficulty: int,
    tags: List[str],
) -> List[dict]:
    all_text = "\n".join(item["content"] for item in results)
    terms = _extract_terms(all_text)
    if topic and 2 <= len(topic) <= 12 and topic not in terms:
        terms.insert(0, topic)
    sentences = _collect_sentences(results, terms, topic)
    if not sentences:
        return []

    relevant = [item for item in sentences if item["score"] > 0][:20]
    pool = relevant if len(relevant) >= 3 else sentences[:20]
    random.shuffle(pool)
    sentences = pool
    cursor = 0

    def next_sentence():
        nonlocal cursor
        item = sentences[cursor % len(sentences)]
        cursor += 1
        return item

    def source_note(chunk):
        page = f" 第{chunk['page']}页" if chunk.get("page") else ""
        return f"{chunk['document']}{page}"

    def base_item(qtype, stem, options, answer, explanation, chunk, level=None):
        return {
            "type": qtype,
            "stem": stem,
            "options": options,
            "answer": answer,
            "explanation": explanation,
            "difficulty": int(clamp(level or difficulty, 1, 5)),
            "source_chunk_ids": [chunk["chunk_id"]],
            "source_note": source_note(chunk),
            "knowledge_point": topic,
            "suggested_tags": list(dict.fromkeys([topic] + tags)),
        }

    generated: List[dict] = []
    for qtype, count in counts.items():
        for _ in range(count):
            if not sentences:
                break
            item = next_sentence()
            sentence = item["text"]
            chunk = item["chunk"]
            inside = [term for term in terms if term in sentence]
            if not inside:
                continue
            term = max(inside, key=len)

            if qtype in ("single", "fill"):
                cloze = sentence.replace(term, "______", 1)
                if qtype == "fill":
                    generated.append(
                        base_item(
                            "fill",
                            "请根据课件原文补全下列空缺（填写专业术语）：\n" + cloze,
                            [],
                            [term],
                            f"原文依据：{sentence}",
                            chunk,
                        )
                    )
                    continue
                distractors = [
                    candidate
                    for candidate in terms
                    if candidate != term and candidate not in sentence
                ][:30]
                if len(distractors) < 3:
                    continue
                correct = term
                values = random.sample(distractors, 3) + [correct]
                random.shuffle(values)
                answer_index = values.index(correct)
                letters = [_option_letter(i) for i in range(len(values))]
                generated.append(
                    base_item(
                        "single",
                        "根据课件原文，下列选项中最适合填入空白处的是（　）。\n" + cloze,
                        values,
                        [_option_letter(answer_index)],
                        f"原文依据：{sentence}\n选项 {'ABCD'[answer_index]} 为原文中的“{correct}”。",
                        chunk,
                    )
                )
            elif qtype == "judge":
                make_false = random.random() < 0.5
                statement = sentence
                is_true = "正确"
                if make_false:
                    changed = _make_false(sentence, item["terms"], terms)
                    if changed:
                        statement = changed
                        is_true = "错误"
                generated.append(
                    base_item(
                        "judge",
                        "请判断下列说法是否符合课件内容：\n" + statement,
                        ["正确", "错误"],
                        [is_true],
                        f"原文依据：{sentence}",
                        chunk,
                    )
                )
            elif qtype == "multiple":
                if cursor + 2 >= len(sentences):
                    continue
                other = sentences[cursor % len(sentences)]
                cursor += 1
                false_one = _make_false(sentence, item["terms"], terms)
                false_two = _make_false(other["text"], other["terms"], terms)
                if not false_one or not false_two:
                    continue
                options = [sentence, other["text"], false_one, false_two]
                true_indexes = [0, 1]
                order = list(range(4))
                random.shuffle(order)
                options = [options[i] for i in order]
                answer = sorted(_option_letter(order.index(i)) for i in true_indexes)
                generated.append(
                    base_item(
                        "multiple",
                        "根据课件内容，下列说法正确的有（　）。",
                        options,
                        answer,
                        f"原文依据：{sentence}；{other['text']}",
                        chunk,
                        level=min(5, difficulty + 1),
                    )
                )
            elif qtype == "short":
                generated.append(
                    base_item(
                        "short",
                        f"结合课件内容，简述“{term}”的含义、作用或相关过程。",
                        [],
                        [sentence],
                        f"评分要点：能够结合原文说清“{term}”的核心含义与作用。原文：{sentence}",
                        chunk,
                        level=min(5, difficulty + 1),
                    )
                )

    # 去重并限制数量
    unique: List[dict] = []
    seen = set()
    for item in generated:
        key = (item["type"], item["stem"])
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique
