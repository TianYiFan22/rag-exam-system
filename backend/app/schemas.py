from typing import Any, Dict, List, Optional

from pydantic import BaseModel, Field


class LoginIn(BaseModel):
    username: str
    password: str


class CourseIn(BaseModel):
    name: str
    description: str = ""


class TagIn(BaseModel):
    course_id: int
    name: str
    color: str = "blue"


class QuestionIn(BaseModel):
    course_id: int
    type: str
    stem: str
    options: List[str] = Field(default_factory=list)
    answer: List[str] = Field(default_factory=list)
    explanation: str = ""
    difficulty: int = 3
    tags: List[str] = Field(default_factory=list)
    source_chunk_ids: List[int] = Field(default_factory=list)
    source_note: str = ""
    ai_generated: bool = False


class BulkQuestionIn(BaseModel):
    course_id: int
    questions: List[QuestionIn]


class GenerationIn(BaseModel):
    course_id: int
    topic: str
    counts: Dict[str, int] = Field(default_factory=dict)
    difficulty: Optional[int] = None
    document_ids: Optional[List[int]] = None
    tags: List[str] = Field(default_factory=list)
    top_k: int = 8


class PaperRuleIn(BaseModel):
    type: str
    count: int = 5
    score: float = 5
    difficulty: Optional[int] = None
    tag_ids: List[int] = Field(default_factory=list)


class PaperGenerateIn(BaseModel):
    course_id: int
    title: str
    description: str = ""
    duration_min: int = 60
    rules: List[PaperRuleIn]
    pass_ratio: float = 0.6


class PaperItemIn(BaseModel):
    question_id: int
    score: float


class PaperUpdateIn(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    duration_min: Optional[int] = None
    pass_score: Optional[float] = None
    items: Optional[List[PaperItemIn]] = None


class ExamIn(BaseModel):
    paper_id: int
    title: str
    description: str = ""
    start_at: Optional[str] = None
    end_at: Optional[str] = None
    duration_min: Optional[int] = None
    status: str = "published"


class ExamUpdateIn(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    start_at: Optional[str] = None
    end_at: Optional[str] = None
    duration_min: Optional[int] = None
    status: Optional[str] = None


class AnswerItemIn(BaseModel):
    question_id: int
    answer: Any = None


class SaveAnswersIn(BaseModel):
    answers: List[AnswerItemIn]


class GradeItemIn(BaseModel):
    question_id: int
    score: float
    feedback: str = ""


class GradeIn(BaseModel):
    items: List[GradeItemIn]
