from datetime import datetime
from sqlalchemy import Column, String, Integer, Float, DateTime, JSON, ForeignKey
from sqlalchemy.orm import relationship
from app.db.session import Base


class LearningPath(Base):
    __tablename__ = "learning_paths"

    id = Column(String, primary_key=True, index=True)
    student_id = Column(String, nullable=False, index=True)
    course = Column(String, nullable=False)
    path_data = Column(JSON, default=list)
    status = Column(String, default="active")
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)


class LearningBehavior(Base):
    __tablename__ = "learning_behaviors"

    id = Column(String, primary_key=True, index=True)
    student_id = Column(String, nullable=False, index=True)
    knowledge_point_id = Column(String, nullable=True)
    behavior_type = Column(String, nullable=False)
    duration = Column(Integer, default=0)
    score = Column(Float, nullable=True)
    data = Column(JSON, default=dict)
    timestamp = Column(DateTime, default=datetime.utcnow)


class ErrorBook(Base):
    __tablename__ = "error_books"

    id = Column(String, primary_key=True, index=True)
    student_id = Column(String, nullable=False, index=True)
    topic = Column(String, nullable=False)
    question = Column(String, default="")
    student_answer = Column(String, default="")
    correct_answer = Column(String, default="")
    error_type = Column(String, default="concept")
    source = Column(String, default="tutor")
    retry_count = Column(Integer, default=0)
    last_retry_correct = Column(Integer, default=0)
    created_at = Column(DateTime, default=datetime.utcnow)
    updated_at = Column(DateTime, default=datetime.utcnow, onupdate=datetime.utcnow)