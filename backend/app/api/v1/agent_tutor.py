"""
智能辅导多智能体 API 路由
主路由 Agent → 4 个专业 Agent 协同架构
"""
import uuid
import json
from typing import Optional, List, Dict, Any

from fastapi import APIRouter, Depends, Path
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.schemas.assessment import ApiResponse
from app.api.deps import get_current_user
from app.models.user import User
from app.models.behavior import ErrorBook
from app.db.session import SessionLocal
from app.services.agent_router import agent_router
from app.services.knowledge_agent import knowledge_agent
from app.services.code_agent import code_agent
from app.services.multimodal_agent import multimodal_agent
from app.services.analysis_agent import analysis_agent
from app.services.model_fallback import model_fallback, degrade_recognition_to_friendly


router = APIRouter(prefix="/tutor/agent", tags=["智能辅导-多智能体"])


# ─── 请求模型 ──────────────────────────────────────

class AgentQueryRequest(BaseModel):
    question: str = Field(..., description="用户问题")
    mode: Optional[str] = Field(None, description="显式模式：code/multimodal")
    has_image: bool = Field(False, description="是否包含图片")
    knowledge_point_id: Optional[str] = Field(None, description="关联知识点ID")
    answer_mode: Optional[str] = Field(None, description="解答模式：guide/direct/video")
    student_id: Optional[str] = Field(None, description="学生ID（用于学情分析）")
    conversation_context: Optional[str] = Field(None, description="对话上下文")
    skill_type: Optional[str] = Field(None, description="技能标签类型：image/diagram/mindmap/knowledge_graph/whiteboard，命中即强制走对应能力链路")


class CodeExerciseRequest(BaseModel):
    question: str = Field(..., description="用户问题")
    sub_intent: str = Field("generate", description="子意图：generate/debug/explain")
    knowledge_point: str = Field("", description="关联知识点")
    code_snippet: str = Field("", description="代码片段（调试用）")
    difficulty: str = Field("medium", description="难度：easy/medium/hard")


class MultimodalGenerateRequest(BaseModel):
    topic: str = Field(..., description="主题")
    diagram_type: str = Field("flow_chart", description="图表类型：flow_chart/architecture/mindmap")
    content: str = Field("", description="补充内容")
    question: str = Field("", description="关联问题（用于视频脚本）")


class WhiteboardValidateRequest(BaseModel):
    session_id: str = Field(..., description="白板会话ID")
    step_index: int = Field(..., description="步骤序号")
    step_content: str = Field(..., description="步骤内容（OCR识别文本）")
    expected_answer: str = Field("", description="期望答案（可选）")


# ─── 端点 ──────────────────────────────────────────

@router.post("/query", response_model=ApiResponse)
async def agent_query(body: AgentQueryRequest, current_user: User = Depends(get_current_user)):
    """主路由入口 - 三步意图识别后分发到专业 Agent"""
    # Step0-3: 意图识别（skill_type 技能标签强制路由 > 规则覆盖 > 关键词 > LLM 兜底）
    decision = await agent_router.route(
        question=body.question,
        mode=body.mode,
        has_image=body.has_image,
        knowledge_point_id=body.knowledge_point_id,
        answer_mode=body.answer_mode,
        skill_type=body.skill_type,
    )

    # 分发到对应 Agent
    if decision.agent == "knowledge":
        result = await _dispatch_knowledge(body, current_user, decision)
    elif decision.agent == "code":
        result = await _dispatch_code(body, decision)
    elif decision.agent == "multimodal":
        result = await _dispatch_multimodal(body, decision)
    elif decision.agent == "whiteboard":
        result = await _dispatch_whiteboard(body)
    elif decision.agent == "analysis":
        result = await _dispatch_analysis(body, current_user, decision)
    else:
        result = {"error": "未知路由"}

    return ApiResponse(
        success=True,
        message="辅导请求已处理",
        data={
            "query_id": str(uuid.uuid4()),
            "routed_agent": decision.agent,
            "intent": decision.intent,
            "confidence": decision.confidence,
            "from_keyword": decision.from_keyword,
            "result": result,
        },
    )


def _detect_tutor_state(question: str) -> str:
    """意图检测：根据用户问题关键词确定状态机阶段（与 knowledge_agent.process 保持一致）"""
    q = question or ""
    if any(kw in q for kw in ['举例', '例子', '举个', '具体', '生活中的', '实际应用']):
        return "example"
    if any(kw in q for kw in ['出一题', '练习题', '做一道', '考一考', '题目', '刷题']):
        return "practice"
    if any(kw in q for kw in ['总结', '复习', '回顾', '要点']):
        return "summary"
    if any(kw in q for kw in ['解释', '讲解', '什么是', '定义', '原理', '怎么', '为什么']):
        return "explain"
    return "identify"


@router.post("/stream")
async def agent_stream(body: AgentQueryRequest, current_user: User = Depends(get_current_user)):
    """SSE 流式辅导 - 增量 token 输出（meta 元数据 + token 增量 + done 结束）"""
    async def event_generator():
        decision = await agent_router.route(
            question=body.question,
            mode=body.mode,
            has_image=body.has_image,
            knowledge_point_id=body.knowledge_point_id,
            answer_mode=body.answer_mode,
            skill_type=body.skill_type,
        )

        # 发送路由决策事件
        yield f"data: {json.dumps({'type': 'route', 'agent': decision.agent, 'intent': decision.intent})}\n\n"

        # 根据 Agent 类型生成流式输出
        if decision.agent == "knowledge" and not body.skill_type:
            # 复用与非流式一致的主题提取 + 状态机阶段检测，先发送 meta 元数据事件
            from app.services.question_analyzer import question_analyzer
            from app.services.rag_service import rag_service
            from app.services.knowledge_agent import STATE_PROMPTS
            try:
                analysis = question_analyzer.analyze_question(body.question)
                kp = (analysis.get("knowledge_points") or [""])[0]
            except Exception:
                kp = ""
            state = _detect_tutor_state(body.question)
            yield f"data: {json.dumps({'type': 'meta', 'knowledge_point': kp, 'state': state})}\n\n"
            # 使用状态机对应阶段的 prompt + RAG 教材上下文（内容风格与非流式一致）
            sp = STATE_PROMPTS.get(state, STATE_PROMPTS["identify"])
            try:
                prompt_text = sp["prompt"].format(question=body.question, knowledge_point=kp or body.question)
            except Exception:
                prompt_text = sp["prompt"]
            try:
                grounding = rag_service.build_grounding_context(kp) if kp else ""
            except Exception:
                grounding = ""
            system_content = "你是一个专业的辅导助手。请用清晰易懂的语言回答学生的问题，结合实例进行讲解。"
            if grounding:
                system_content += f"\n\n以下是相关教材内容，请结合讲解：\n{grounding}"
            messages = [
                {"role": "system", "content": system_content},
                {"role": "user", "content": prompt_text},
            ]
            async for token in model_fallback.generate_stream(messages, temperature=sp.get("temperature", 0.5), max_tokens=sp.get("max_tokens", 4096)):
                yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
        elif decision.agent == "knowledge" or decision.agent == "code":
            messages = _build_knowledge_messages(body) if decision.agent == "knowledge" else _build_code_messages(body)
            async for token in model_fallback.generate_stream(messages, temperature=0.5, max_tokens=2000):
                yield f"data: {json.dumps({'type': 'token', 'content': token})}\n\n"
        else:
            # 其他类型（含技能链路）先走非流式，再以 result 事件整体返回
            result = await _dispatch_simple(body, decision)
            yield f"data: {json.dumps({'type': 'result', 'content': result})}\n\n"

        yield f"data: {json.dumps({'type': 'done'})}\n\n"

    return StreamingResponse(
        event_generator(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@router.get("/analysis/{student_id}", response_model=ApiResponse)
async def get_analysis(
    student_id: str = Path(..., description="学生ID"),
    current_user: User = Depends(get_current_user),
):
    """学情分析 - 四维诊断"""
    result = await analysis_agent.analyze(student_id)
    return ApiResponse(
        success=True,
        message="学情分析完成",
        data=result,
    )


@router.post("/code-exercise", response_model=ApiResponse)
async def code_exercise(body: CodeExerciseRequest, current_user: User = Depends(get_current_user)):
    """代码练习 - 出题/调试/生成"""
    result = await code_agent.process(
        question=body.question,
        sub_intent=body.sub_intent,
        knowledge_point=body.knowledge_point,
        code_snippet=body.code_snippet,
        difficulty=body.difficulty,
    )
    return ApiResponse(
        success=True,
        message="代码练习已处理",
        data=result,
    )


@router.post("/multimodal-generate", response_model=ApiResponse)
async def multimodal_generate(body: MultimodalGenerateRequest, current_user: User = Depends(get_current_user)):
    """多模态生成 - 示意图/视频脚本"""
    try:
        if body.question:
            result = await multimodal_agent.generate_video_script(body.topic, body.question)
        else:
            result = await multimodal_agent.generate_diagram(body.topic, body.diagram_type, body.content)

        # 移除可能导致序列化问题的 SVG 字段
        result.pop("fallback_svg", None)

        return ApiResponse(
            success=result.get("success", True),
            message="多模态生成完成",
            data=result,
        )
    except Exception as e:
        return ApiResponse(
            success=False,
            message=f"多模态生成失败：{str(e)}",
            data={"error": str(e)},
        )


@router.post("/whiteboard-validate", response_model=ApiResponse)
async def whiteboard_validate(body: WhiteboardValidateRequest, current_user: User = Depends(get_current_user)):
    """手写白板步骤校验"""
    prompt = f"""请校验以下解题步骤的正确性：

步骤序号：{body.step_index}
步骤内容：{body.step_content}
期望答案：{body.expected_answer or "无"}

请判断：
1. 步骤是否正确
2. 如有错误，指出具体问题
3. 给出修正建议

输出 JSON 格式：
{{"is_correct": true/false, "feedback": "反馈内容", "suggestion": "修正建议"}}"""

    try:
        from app.services.llm_service import llm_service
        import json as json_mod

        result = await llm_service.generate(prompt, temperature=0.2, max_tokens=500)
        if result:
            result = result.strip()
            if result.startswith("```"):
                result = result.split("\n", 1)[1] if "\n" in result else result
                if result.endswith("```"):
                    result = result[:-3]
            validation = json_mod.loads(result)
            return ApiResponse(
                success=True,
                message="步骤校验完成",
                data={
                    "is_correct": validation.get("is_correct", True),
                    "feedback": validation.get("feedback", ""),
                    "suggestion": validation.get("suggestion", ""),
                },
            )
    except Exception as e:
        pass

    # 降级兜底
    degraded = degrade_recognition_to_friendly(str(e) if 'e' in dir() else "校验失败")
    return ApiResponse(
        success=False,
        message=degraded["message"],
        data=degraded,
    )


# ─── 内部调度函数 ──────────────────────────────────

async def _dispatch_knowledge(body: AgentQueryRequest, user: User, decision) -> Dict[str, Any]:
    """分发到知识点辅导 Agent"""
    # 技能链路特殊处理：知识图谱/图片答疑 直接生成友好讲解文本，禁止返回原始 JSON
    if decision.intent in ("knowledge_graph", "image_query"):
        return await _dispatch_skill_knowledge(body, decision)

    state = knowledge_agent.create_session(
        user_id=str(user.id),
        question=body.question,
    )

    # 先用 question_analyzer 分析题目
    analysis = None
    try:
        from app.services.question_analyzer import question_analyzer
        analysis = question_analyzer.analyze_question(body.question)
        state.knowledge_points = analysis.get("knowledge_points", [])
    except Exception:
        pass

    # 处理辅导请求（传入 question 作为 user_input 以触发意图检测）
    result = await knowledge_agent.process(state.session_id, user_input=body.question)
    return result


async def _dispatch_skill_knowledge(body: AgentQueryRequest, decision) -> Dict[str, Any]:
    """技能链路（知识图谱/图片答疑）：直接生成友好讲解文本，禁止返回原始 JSON/代码块

    - knowledge_graph：围绕知识点生成友好讲解（前置依赖+关联延伸+实例），图谱卡片由前端另行渲染
    - image_query：以识别到的题目内容为问题主体，走解题/讲解链路，针对题目本身作答
    """
    from app.services.llm_service import llm_service

    q = (body.question or "").strip()
    if decision.intent == "knowledge_graph":
        prompt = f"""请详细讲解知识点「{q}」，帮助学生建立知识依赖关系。

请包含：
1. 清晰的定义和核心概念
2. 需要先掌握的前置知识（依赖基础）
3. 与之相关的延伸知识点
4. 一个简短的实例帮助理解

要求：用自然流畅的中文段落讲解，不要输出 JSON、不要输出代码块、不要罗列原始数据。"""
    else:  # image_query
        prompt = f"""请解答以下题目，给出清晰的解题过程和最终答案。

题目：{q}

要求：
1. 先简要分析题目考查的知识点
2. 给出分步解题过程
3. 最后给出明确答案
用自然流畅的中文讲解，不要输出 JSON、不要输出代码块。"""

    try:
        result = await llm_service.generate(prompt, temperature=0.3, max_tokens=1500)
        if result:
            return {"content": result, "knowledge_point": q}
    except Exception:
        pass
    return {"content": "生成失败，请稍后重试。", "knowledge_point": q}


async def _dispatch_code(body: AgentQueryRequest, decision) -> Dict[str, Any]:
    """分发到代码练习 Agent"""
    result = await code_agent.process(
        question=body.question,
        sub_intent=decision.intent if decision.intent in ("generate", "debug", "explain") else "generate",
        knowledge_point="",
    )
    return result


async def _dispatch_multimodal(body: AgentQueryRequest, decision) -> Dict[str, Any]:
    """分发到多模态生成 Agent（意图区分：思维导图 mindmap / 其他示意图 flow_chart）"""
    diagram_type = "mindmap" if decision.intent == "generate_mindmap" else "flow_chart"
    result = await multimodal_agent.generate_diagram(
        topic=body.question,
        diagram_type=diagram_type,
        content=body.conversation_context or "",
    )
    return result


async def _dispatch_whiteboard(body: AgentQueryRequest) -> Dict[str, Any]:
    """解题白板技能：生成结构化分步解题（前端在对话气泡内渲染步骤卡片 + 逐步骤 AI 校验）"""
    prompt = f"""请分步解答以下问题，输出结构化分步解题方案：

题目：{body.question}

请输出 JSON 格式：
{{"steps": [{{"title": "第1步：...", "content": "步骤内容（包含公式与推导）"}}], "answer": "最终答案"}}

要求：
1. 3-6 个步骤，每步聚焦一个推理点
2. 内容简洁清晰，使用中文
3. 只输出 JSON，不要其他文字"""

    try:
        from app.services.llm_service import llm_service
        import json as json_mod

        result = await llm_service.generate(
            "你是一个擅长把问题拆解成清晰步骤的解题教练。\n\n" + prompt,
            temperature=0.3, max_tokens=1500,
        )
        if result:
            result = result.strip()
            if result.startswith("```"):
                result = result.split("\n", 1)[1] if "\n" in result else result
                if result.endswith("```"):
                    result = result[:-3]
            data = json_mod.loads(result)
            steps = data.get("steps") or []
            if steps:
                return {
                    "content": f"已为这道题生成分步解题方案（共 {len(steps)} 步），可逐步查看，并点击「AI 校验」验证每一步是否正确：",
                    "steps": steps,
                    "answer": data.get("answer", ""),
                }
    except Exception:
        pass

    # 降级兜底：纯文本分步解答（不返回原始 JSON）
    try:
        from app.services.llm_service import llm_service
        fallback = await llm_service.generate(
            f"请分步解答以下问题，用清晰的步骤说明（不要输出 JSON）：\n{body.question}",
            temperature=0.3, max_tokens=1500,
        )
        if fallback:
            return {"content": fallback, "steps": [], "answer": ""}
    except Exception:
        pass

    return {"content": "分步解题生成失败，请检查网络后重试。", "steps": [], "answer": ""}


async def _dispatch_analysis(body: AgentQueryRequest, user: User, decision) -> Dict[str, Any]:
    """分发到学情分析 Agent"""
    student_id = body.student_id or str(user.id)
    result = await analysis_agent.analyze(student_id)
    return result


async def _dispatch_simple(body: AgentQueryRequest, decision) -> Dict[str, Any]:
    """简单调度（非流式场景）"""
    if decision.agent == "code":
        return await _dispatch_code(body, decision)
    elif decision.agent == "multimodal":
        return await _dispatch_multimodal(body, decision)
    elif decision.agent == "analysis":
        return await _dispatch_analysis(body, None, decision)
    else:
        return {"content": "请使用 /stream 端点获取流式辅导。"}


def _build_knowledge_messages(body: AgentQueryRequest) -> List[Dict[str, str]]:
    """构建知识点辅导消息"""
    return [
        {
            "role": "system",
            "content": "你是一个专业的机器学习和数据挖掘辅导助手。请用清晰易懂的语言回答学生的问题，结合实例进行讲解。",
        },
        {
            "role": "user",
            "content": body.question,
        },
    ]


def _build_code_messages(body: AgentQueryRequest) -> List[Dict[str, str]]:
    """构建代码练习消息"""
    return [
        {
            "role": "system",
            "content": "你是一个编程教育助手。请帮助学生理解和实现算法代码。",
        },
        {
            "role": "user",
            "content": body.question,
        },
    ]

# ─── 错题本接口 ────────────────────────────────────

class ErrorBookRequest(BaseModel):
    topic: str = Field(..., description="知识点名称")
    question: str = Field("", description="题目内容")
    student_answer: str = Field("", description="学生答案")
    correct_answer: str = Field("", description="正确答案")
    error_type: str = Field("concept", description="错误类型：concept/calculation/comprehension")
    source: str = Field("tutor", description="来源：tutor/practice/whiteboard")


@router.post("/error-book", response_model=ApiResponse)
async def add_error_book(body: ErrorBookRequest, current_user: User = Depends(get_current_user)):
    """收录错题到数据库"""
    db = SessionLocal()
    try:
        # 检查是否已存在相同知识点的错题
        existing = db.query(ErrorBook).filter(
            ErrorBook.student_id == current_user.id,
            ErrorBook.topic == body.topic,
        ).first()
        if existing:
            # 更新已有记录
            existing.question = body.question or existing.question
            existing.student_answer = body.student_answer
            existing.correct_answer = body.correct_answer
            existing.error_type = body.error_type
            existing.retry_count += 1
            db.commit()
            return ApiResponse(success=True, message="错题已更新", data={"id": existing.id, "retry_count": existing.retry_count})
        # 新增
        error_id = str(uuid.uuid4())
        error = ErrorBook(
            id=error_id,
            student_id=current_user.id,
            topic=body.topic,
            question=body.question,
            student_answer=body.student_answer,
            correct_answer=body.correct_answer,
            error_type=body.error_type,
            source=body.source,
        )
        db.add(error)
        db.commit()
        return ApiResponse(success=True, message="错题已收录", data={"id": error_id, "topic": body.topic})
    finally:
        db.close()


@router.get("/error-book", response_model=ApiResponse)
async def get_error_book(current_user: User = Depends(get_current_user)):
    """获取当前学生的错题本"""
    db = SessionLocal()
    try:
        errors = db.query(ErrorBook).filter(
            ErrorBook.student_id == current_user.id
        ).order_by(ErrorBook.created_at.desc()).limit(50).all()
        return ApiResponse(
            success=True,
            message="获取错题本成功",
            data={
                "errors": [
                    {
                        "id": e.id,
                        "topic": e.topic,
                        "question": e.question,
                        "student_answer": e.student_answer,
                        "correct_answer": e.correct_answer,
                        "error_type": e.error_type,
                        "source": e.source,
                        "retry_count": e.retry_count,
                        "created_at": e.created_at.isoformat() if e.created_at else "",
                    }
                    for e in errors
                ],
                "total": len(errors),
            },
        )
    finally:
        db.close()


@router.delete("/error-book/{error_id}", response_model=ApiResponse)
async def delete_error_book(error_id: str, current_user: User = Depends(get_current_user)):
    """删除错题"""
    db = SessionLocal()
    try:
        error = db.query(ErrorBook).filter(
            ErrorBook.id == error_id,
            ErrorBook.student_id == current_user.id,
        ).first()
        if not error:
            return ApiResponse(success=False, message="错题不存在")
        db.delete(error)
        db.commit()
        return ApiResponse(success=True, message="错题已删除")
    finally:
        db.close()
