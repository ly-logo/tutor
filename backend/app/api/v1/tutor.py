import uuid
from datetime import datetime, timezone
from typing import Optional

from pydantic import BaseModel
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.behavior import LearningBehavior
from app.schemas.assessment import ApiResponse
from app.schemas.tutor import PhotoQueryRequest
from app.api.deps import get_current_user
from app.db.session import get_db
from app.services.llm_service import llm_service
from app.services.vision_service import VisionService


class TutorQueryRequest(BaseModel):
    question: str
    knowledge_point_id: Optional[str] = None
    preferred_format: Optional[str] = "text"


class TutorFeedbackRequest(BaseModel):
    query_id: str
    rating: int
    feedback: Optional[str] = None
    is_helpful: bool


router = APIRouter(prefix="/tutor", tags=["智能辅导"])


@router.post("/query", response_model=ApiResponse)
async def tutor_query(body: TutorQueryRequest, current_user: User = Depends(get_current_user)):
    result = await llm_service.answer_question(body.question, body.knowledge_point_id)

    return ApiResponse(
        success=True,
        message="答疑完成",
        data={
            "query_id": str(uuid.uuid4()),
            "user_id": current_user.id,
            "question": body.question,
            "answer": result["answer"],
            "answer_type": body.preferred_format or "text",
            "knowledge_point_id": body.knowledge_point_id or "",
            "confidence_score": result["confidence_score"],
            "related_resources": result["related_resources"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )


@router.post("/feedback", response_model=ApiResponse)
def tutor_feedback(body: TutorFeedbackRequest, current_user: User = Depends(get_current_user)):
    return ApiResponse(
        success=True,
        message="反馈提交成功",
        data={
            "query_id": body.query_id,
            "rating": body.rating,
            "is_helpful": body.is_helpful,
            "feedback": body.feedback,
            "updated_at": datetime.now(timezone.utc).isoformat(),
        },
    )


@router.post("/photo-query", response_model=ApiResponse)
async def tutor_photo_query(body: PhotoQueryRequest, current_user: User = Depends(get_current_user)):
    result = await llm_service.answer_with_image(
        body.image_base64,
        body.knowledge_point_id,
        body.additional_context
    )

    if not result.get("success"):
        return ApiResponse(
            success=False,
            message=result.get("error", "答疑失败"),
            data={
                "query_id": str(uuid.uuid4()),
                "user_id": current_user.id,
                "question": result.get("question", ""),
                "error": result.get("error", "")
            }
        )

    return ApiResponse(
        success=True,
        message="答疑完成",
        data={
            "query_id": str(uuid.uuid4()),
            "user_id": current_user.id,
            "question": result["question"],
            "answer": result["answer"],
            "explanation": result["explanation"],
            "solution_steps": result["solution_steps"],
            "related_knowledge": result["related_knowledge"],
            "confidence_score": result["confidence_score"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )


@router.post("/photo-analyze", response_model=ApiResponse)
async def tutor_photo_analyze(body: PhotoQueryRequest, current_user: User = Depends(get_current_user)):
    vision_service = VisionService()
    result = await vision_service.analyze_image(body.image_base64)

    if not result.get("success"):
        return ApiResponse(
            success=False,
            message=result.get("error", "图片分析失败"),
            data={}
        )

    return ApiResponse(
        success=True,
        message="图片分析完成",
        data={
            "query_id": str(uuid.uuid4()),
            "user_id": current_user.id,
            "question_text": result["question_text"],
            "question_type": result["question_type"],
            "options": result["options"],
            "subject": result["subject"],
            "confidence": result["confidence"],
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )


@router.get("/history/{student_id}", response_model=ApiResponse)
def get_tutor_history(student_id: str, db: Session = Depends(get_db)):
    from app.models.behavior import LearningBehavior

    behaviors = db.query(LearningBehavior).filter(
        LearningBehavior.student_id == student_id,
        LearningBehavior.action_type == "tutor_query"
    ).order_by(LearningBehavior.created_at.desc()).all()

    history = []
    for behavior in behaviors:
        metadata = behavior.action_metadata or {}
        history.append({
            "id": behavior.id,
            "question": metadata.get("question", ""),
            "answer": metadata.get("answer", ""),
            "knowledge_point_id": behavior.node_id,
            "timestamp": behavior.created_at.isoformat() if behavior.created_at else "",
        })

    return ApiResponse(
        success=True,
        message="获取历史记录成功",
        data={
            "student_id": student_id,
            "history": history,
            "total": len(history),
        },
    )


@router.post("/ocr", response_model=ApiResponse)
async def tutor_ocr(body: PhotoQueryRequest, current_user: User = Depends(get_current_user)):
    vision_service = VisionService()
    result = await vision_service.analyze_image(body.image_base64)

    if not result.get("success"):
        return ApiResponse(
            success=False,
            message=result.get("error", "OCR识别失败"),
            data={}
        )

    return ApiResponse(
        success=True,
        message="OCR识别完成",
        data={
            "query_id": str(uuid.uuid4()),
            "user_id": current_user.id,
            "question_text": result.get("question_text", ""),
            "question_type": result.get("question_type", ""),
            "options": result.get("options", []),
            "subject": result.get("subject", ""),
            "confidence": result.get("confidence", 0),
            "timestamp": datetime.now(timezone.utc).isoformat(),
        },
    )
