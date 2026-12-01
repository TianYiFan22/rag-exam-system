from datetime import datetime

from sqlalchemy import (
    Boolean,
    Column,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    LargeBinary,
    String,
    Table,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship

from .database import Base

question_tags = Table(
    "question_tags",
    Base.metadata,
    Column("question_id", Integer, ForeignKey("questions.id", ondelete="CASCADE"), primary_key=True),
    Column("tag_id", Integer, ForeignKey("tags.id", ondelete="CASCADE"), primary_key=True),
)


def now() -> datetime:
    return datetime.now()


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True)
    username = Column(String(64), unique=True, nullable=False, index=True)
    password_hash = Column(String(255), nullable=False)
    name = Column(String(64), nullable=False)
    role = Column(String(16), nullable=False, default="student")  # teacher / student
    created_at = Column(DateTime, default=now)


class Course(Base):
    __tablename__ = "courses"

    id = Column(Integer, primary_key=True)
    name = Column(String(128), nullable=False)
    description = Column(Text, default="")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=now)

    documents = relationship("Document", back_populates="course", cascade="all, delete-orphan")
    questions = relationship("Question", back_populates="course", cascade="all, delete-orphan")
    tags = relationship("Tag", back_populates="course", cascade="all, delete-orphan")


class Document(Base):
    __tablename__ = "documents"

    id = Column(Integer, primary_key=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    filename = Column(String(255), nullable=False)
    stored_name = Column(String(255), default="")
    ext = Column(String(16), default="pdf")
    size = Column(Integer, default=0)
    pages = Column(Integer, default=0)
    chunk_count = Column(Integer, default=0)
    status = Column(String(16), default="ready")  # processing / ready / failed
    error = Column(Text, default="")
    created_at = Column(DateTime, default=now)

    course = relationship("Course", back_populates="documents")
    chunks = relationship("Chunk", back_populates="document", cascade="all, delete-orphan")


class Chunk(Base):
    __tablename__ = "chunks"

    id = Column(Integer, primary_key=True)
    document_id = Column(Integer, ForeignKey("documents.id", ondelete="CASCADE"), nullable=False, index=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    seq = Column(Integer, default=0)
    page = Column(Integer, nullable=True)
    content = Column(Text, nullable=False)
    vector = Column(LargeBinary, nullable=True)
    created_at = Column(DateTime, default=now)

    document = relationship("Document", back_populates="chunks")


class Tag(Base):
    __tablename__ = "tags"
    __table_args__ = (UniqueConstraint("course_id", "name", name="uq_tag_course_name"),)

    id = Column(Integer, primary_key=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    name = Column(String(64), nullable=False)
    color = Column(String(16), default="blue")

    course = relationship("Course", back_populates="tags")
    questions = relationship("Question", secondary=question_tags, back_populates="tags")


class Question(Base):
    __tablename__ = "questions"

    id = Column(Integer, primary_key=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    type = Column(String(16), nullable=False, index=True)  # single / multiple / judge / fill / short
    stem = Column(Text, nullable=False)
    options = Column(Text, default="[]")  # JSON list[str]
    answer = Column(Text, default="[]")  # JSON list[str]
    explanation = Column(Text, default="")
    difficulty = Column(Integer, default=3)
    source_chunk_ids = Column(Text, default="[]")  # JSON list[int]
    source_note = Column(String(255), default="")
    ai_generated = Column(Boolean, default=False)
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=now)
    updated_at = Column(DateTime, default=now, onupdate=now)

    course = relationship("Course", back_populates="questions")
    tags = relationship("Tag", secondary=question_tags, back_populates="questions")


class Paper(Base):
    __tablename__ = "papers"

    id = Column(Integer, primary_key=True)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, default="")
    duration_min = Column(Integer, default=60)
    total_score = Column(Float, default=100)
    pass_score = Column(Float, default=60)
    status = Column(String(16), default="ready")
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=now)

    items = relationship(
        "PaperQuestion",
        back_populates="paper",
        cascade="all, delete-orphan",
        order_by="PaperQuestion.seq",
    )


class PaperQuestion(Base):
    __tablename__ = "paper_questions"

    id = Column(Integer, primary_key=True)
    paper_id = Column(Integer, ForeignKey("papers.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False)
    score = Column(Float, default=5)
    seq = Column(Integer, default=0)

    paper = relationship("Paper", back_populates="items")
    question = relationship("Question")


class Exam(Base):
    __tablename__ = "exams"

    id = Column(Integer, primary_key=True)
    paper_id = Column(Integer, ForeignKey("papers.id", ondelete="CASCADE"), nullable=False)
    course_id = Column(Integer, ForeignKey("courses.id", ondelete="CASCADE"), nullable=False, index=True)
    title = Column(String(255), nullable=False)
    description = Column(Text, default="")
    start_at = Column(DateTime, nullable=True)
    end_at = Column(DateTime, nullable=True)
    duration_min = Column(Integer, default=60)
    status = Column(String(16), default="published")  # draft / published / closed
    created_by = Column(Integer, ForeignKey("users.id"), nullable=True)
    created_at = Column(DateTime, default=now)

    paper = relationship("Paper")
    attempts = relationship("Attempt", back_populates="exam", cascade="all, delete-orphan")


class Attempt(Base):
    __tablename__ = "attempts"
    __table_args__ = (UniqueConstraint("exam_id", "student_id", name="uq_attempt_exam_student"),)

    id = Column(Integer, primary_key=True)
    exam_id = Column(Integer, ForeignKey("exams.id", ondelete="CASCADE"), nullable=False, index=True)
    student_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True)
    status = Column(String(16), default="in_progress")  # in_progress / submitted / graded
    started_at = Column(DateTime, default=now)
    submitted_at = Column(DateTime, nullable=True)
    score = Column(Float, default=0)
    objective_score = Column(Float, default=0)
    subjective_score = Column(Float, default=0)
    graded_at = Column(DateTime, nullable=True)

    exam = relationship("Exam", back_populates="attempts")
    student = relationship("User")
    answers = relationship("AttemptAnswer", back_populates="attempt", cascade="all, delete-orphan")


class AttemptAnswer(Base):
    __tablename__ = "attempt_answers"
    __table_args__ = (UniqueConstraint("attempt_id", "question_id", name="uq_answer_attempt_question"),)

    id = Column(Integer, primary_key=True)
    attempt_id = Column(Integer, ForeignKey("attempts.id", ondelete="CASCADE"), nullable=False, index=True)
    question_id = Column(Integer, ForeignKey("questions.id", ondelete="CASCADE"), nullable=False)
    answer = Column(Text, default="")  # JSON 编码的答案
    score = Column(Float, nullable=True)
    max_score = Column(Float, default=0)
    graded = Column(Boolean, default=False)
    feedback = Column(Text, default="")
    updated_at = Column(DateTime, default=now, onupdate=now)

    attempt = relationship("Attempt", back_populates="answers")
    question = relationship("Question")
