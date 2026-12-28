"""Knowledge Graph API — returns graph data with student mastery status."""
import json
from pathlib import Path
from typing import Optional, Dict, Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.user import User
from app.models.portrait import StudentPortrait
from app.schemas.assessment import ApiResponse
from app.api.deps import get_current_user, get_optional_user
from app.services.rag_service import rag_service

router = APIRouter(prefix="/knowledge-graph", tags=["知识图谱"])

_KG_PATH = (
    Path(__file__).resolve().parent.parent.parent.parent.parent
    / "frontend" / "public" / "knowledge_graph.json"
)

_kg_cache = None


def _load_knowledge_graph() -> dict:
    global _kg_cache
    if _kg_cache is None:
        with open(_KG_PATH, "r", encoding="utf-8") as f:
            _kg_cache = json.load(f)
    return _kg_cache


def _get_mastery_status(node_id: str, knowledge_level: dict) -> str:
    if not knowledge_level:
        return "unlearned"
    level = knowledge_level.get(node_id, "unlearned")
    if level in ("mastered", "learning", "unlearned"):
        return level
    return "unlearned"


def _build_tree_from_nodes(nodes: list, parent_id: Optional[str] = None, level: int = 1) -> dict:
    tree_nodes = []
    for node in nodes:
        if parent_id is None and not node.get("prerequisites"):
            rag_node = rag_service.get_node(node["name"])
            description = rag_node.get("description", "") if rag_node else node.get("description", "")
            brief = description[:80] if description else ""
            
            children = _build_tree_from_nodes(nodes, node["node_id"], level + 1)
            tree_nodes.append({
                "node_id": node["node_id"],
                "name": node["name"],
                "brief": brief,
                "description": description,
                "status": node.get("status", "unlearned"),
                "level": level,
                "difficulty": node.get("difficulty", 1),
                "estimated_time": node.get("estimated_time", 0),
                "bloom_level": node.get("bloom_level", 1),
                "keywords": node.get("keywords", []),
                "children": children,
            })
        elif parent_id and parent_id in (node.get("prerequisites") or []):
            rag_node = rag_service.get_node(node["name"])
            description = rag_node.get("description", "") if rag_node else node.get("description", "")
            brief = description[:80] if description else ""
            
            children = _build_tree_from_nodes(nodes, node["node_id"], level + 1)
            tree_nodes.append({
                "node_id": node["node_id"],
                "name": node["name"],
                "brief": brief,
                "description": description,
                "status": node.get("status", "unlearned"),
                "level": level,
                "difficulty": node.get("difficulty", 1),
                "estimated_time": node.get("estimated_time", 0),
                "bloom_level": node.get("bloom_level", 1),
                "keywords": node.get("keywords", []),
                "children": children,
            })
    return tree_nodes


@router.get("/tree", response_model=ApiResponse)
def get_knowledge_tree(
    course: Optional[str] = Query(None, description="课程名称"),
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """获取知识树结构"""
    kg = _load_knowledge_graph()
    nodes = kg.get("nodes", [])

    if current_user:
        portrait = db.query(StudentPortrait).filter(
            StudentPortrait.user_id == current_user.id
        ).first()
        knowledge_level = portrait.knowledge_level if portrait else {}
    else:
        knowledge_level = {}

    nodes_with_status = []
    for node in nodes:
        node_copy = dict(node)
        node_copy["status"] = _get_mastery_status(node["node_id"], knowledge_level)
        nodes_with_status.append(node_copy)

    tree_roots = _build_tree_from_nodes(nodes_with_status)

    tree = {
        "node_id": "root",
        "name": "机器学习",
        "brief": "机器学习知识图谱",
        "description": "机器学习知识图谱",
        "status": "mastered",
        "level": 0,
        "difficulty": 1,
        "children": tree_roots,
    }

    return ApiResponse(
        success=True,
        message="获取知识树成功",
        data={
            "tree": tree,
            "course_name": "机器学习",
            "course": "machine_learning",
            "is_default": True,
        },
    )


@router.post("/tree/for-user", response_model=ApiResponse)
def get_knowledge_tree_for_user(
    request: Dict[str, Any],
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    """获取用户的知识树（包含学习路径）"""
    course = request.get("course", "machine_learning")
    path_nodes = request.get("path_nodes", [])

    kg = _load_knowledge_graph()
    nodes = kg.get("nodes", [])

    if current_user:
        portrait = db.query(StudentPortrait).filter(
            StudentPortrait.user_id == current_user.id
        ).first()
        knowledge_level = portrait.knowledge_level if portrait else {}
    else:
        knowledge_level = {}

    nodes_with_status = []
    for node in nodes:
        node_copy = dict(node)
        node_copy["status"] = _get_mastery_status(node["node_id"], knowledge_level)
        nodes_with_status.append(node_copy)

    tree_roots = _build_tree_from_nodes(nodes_with_status)

    tree = {
        "node_id": "root",
        "name": "机器学习",
        "brief": "机器学习知识图谱",
        "description": "机器学习知识图谱",
        "status": "mastered",
        "level": 0,
        "difficulty": 1,
        "children": tree_roots,
    }

    return ApiResponse(
        success=True,
        message="获取用户知识树成功",
        data={
            "tree": tree,
            "course_name": "机器学习",
            "course": course,
            "is_default": True,
        },
    )


@router.get("/node/{node_id}", response_model=ApiResponse)
def get_node_detail(
    node_id: str,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    """获取节点详情"""
    from app.models.knowledge import KnowledgeNode
    from sqlalchemy import or_

    kg = _load_knowledge_graph()
    kg_node = None
    for n in kg.get("nodes", []):
        if n.get("node_id") == node_id:
            kg_node = n
            break

    rag_node = rag_service.get_node(node_id)

    if not rag_node and kg_node:
        rag_node = rag_service.get_node(kg_node.get("name", ""))

    if not rag_node:
        db_node = db.query(KnowledgeNode).filter(
            or_(KnowledgeNode.name == node_id, KnowledgeNode.id == node_id)
        ).first()
        if db_node:
            rag_node = {
                "node_id": db_node.id,
                "name": db_node.name,
                "brief": db_node.description[:50] if db_node.description else "",
                "description": db_node.description or "",
                "status": "unlearned",
                "level": 1,
                "difficulty": db_node.difficulty or 1,
                "estimated_time": db_node.estimated_time or 0,
                "bloom_level": 1,
                "keywords": db_node.tags or [],
                "prerequisites": db_node.prerequisites or [],
            }

    if not rag_node and kg_node:
        rag_node = {
            "node_id": kg_node["node_id"],
            "name": kg_node["name"],
            "brief": kg_node.get("description", "")[:80] if kg_node.get("description") else "",
            "description": kg_node.get("description", ""),
            "status": "unlearned",
            "level": 1,
            "difficulty": kg_node.get("difficulty", 1),
            "estimated_time": kg_node.get("estimated_time", 0),
            "bloom_level": kg_node.get("bloom_level", 1),
            "keywords": kg_node.get("keywords", []),
            "prerequisites": kg_node.get("prerequisites", []),
        }

    if not rag_node:
        return ApiResponse(
            success=False,
            message=f"未找到知识点：{node_id}",
            data=None,
        )

    if current_user:
        portrait = db.query(StudentPortrait).filter(
            StudentPortrait.user_id == current_user.id
        ).first()
        knowledge_level = portrait.knowledge_level if portrait else {}
        rag_node["status"] = _get_mastery_status(node_id, knowledge_level)

    search_key = rag_node.get("node_id", node_id)
    if not rag_service.get_node(search_key):
        search_key = rag_node.get("name", node_id)

    prerequisites = rag_service.get_prerequisites(search_key)
    siblings = rag_service.get_siblings_in_domain(search_key)

    return ApiResponse(
        success=True,
        message="获取节点详情成功",
        data={
            "node": rag_node,
            "resources": [],
            "prerequisites": prerequisites,
            "siblings": siblings,
        },
    )


@router.get("", response_model=ApiResponse)
def get_knowledge_graph(
    current_user: Optional[User] = Depends(get_optional_user),
    db: Session = Depends(get_db),
):
    """Return knowledge graph with student mastery status per node."""
    kg = _load_knowledge_graph()

    if current_user:
        portrait = (
            db.query(StudentPortrait)
            .filter(StudentPortrait.user_id == current_user.id)
            .first()
        )
        knowledge_level = portrait.knowledge_level if portrait else {}
    else:
        knowledge_level = {}

    nodes = []
    for raw_node in kg["nodes"]:
        node = dict(raw_node)
        node["status"] = _get_mastery_status(node["node_id"], knowledge_level)
        nodes.append(node)

    edges = []
    edge_set = set()
    for node in nodes:
        for prereq_id in node.get("prerequisites", []):
            key = f"{prereq_id}->{node['node_id']}"
            if key not in edge_set:
                edge_set.add(key)
                edges.append({"source": prereq_id, "target": node["node_id"]})

    return ApiResponse(
        success=True,
        message="获取知识图谱成功",
        data={
            "nodes": nodes,
            "edges": edges,
            "knowledge_domains": kg.get("knowledge_domains", []),
            "learning_paths": kg.get("learning_paths", []),
        },
    )


@router.get("/embeddings", response_model=ApiResponse)
def get_node_embeddings(
    current_user: User = Depends(get_current_user),
):
    """Return pre-computed BGE embeddings for all knowledge graph nodes."""
    embeddings_path = (
        Path(__file__).resolve().parent.parent.parent.parent.parent
        / "frontend" / "public" / "node_embeddings.json"
    )
    if not embeddings_path.exists():
        return ApiResponse(
            success=False,
            message="嵌入文件不存在",
            data=None,
            error_code="EMBEDDINGS_NOT_FOUND",
        )

    with open(embeddings_path, "r", encoding="utf-8") as f:
        embeddings_data = json.load(f)

    return ApiResponse(
        success=True,
        message="获取节点嵌入成功",
        data=embeddings_data,
    )


@router.get("/node-detail", response_model=ApiResponse)
def get_node_detail_deprecated(
    node_name: str = Query(None, description="知识点名称"),
    node_id: str = Query(None, description="知识点ID"),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_user),
):
    """从 RAG 知识库获取知识点详情（兼容旧接口）"""
    from app.models.knowledge import KnowledgeNode
    from sqlalchemy import or_

    search_value = node_name or node_id
    if not search_value:
        return ApiResponse(success=False, message="必须提供node_name或node_id")

    rag_node = rag_service.get_node(search_value)

    if not rag_node:
        db_node = db.query(KnowledgeNode).filter(
            or_(KnowledgeNode.name == search_value, KnowledgeNode.id == search_value)
        ).first()
        if db_node:
            rag_node = rag_service.get_node(db_node.id)

    if not rag_node:
        db_node = db.query(KnowledgeNode).filter(
            or_(KnowledgeNode.name == search_value, KnowledgeNode.id == search_value)
        ).first()
        if db_node:
            rag_node = {
                "node_id": db_node.id,
                "name": db_node.name,
                "description": db_node.description,
                "difficulty": db_node.difficulty,
                "estimated_time": db_node.estimated_time,
                "prerequisites": db_node.prerequisites or [],
                "bloom_level": 1,
                "keywords": db_node.tags or [],
            }

    if not rag_node:
        for name in rag_service._nodes_by_name.keys():
            if search_value in name or name in search_value:
                rag_node = rag_service.get_node(name)
                break

    if not rag_node and node_name:
        db_nodes = db.query(KnowledgeNode).filter(
            or_(
                KnowledgeNode.name.like(f"%{node_name}%"),
                KnowledgeNode.name.like(f"%{node_name}"),
                KnowledgeNode.name.like(f"{node_name}%"),
            )
        ).all()
        if db_nodes:
            db_node = db_nodes[0]
            rag_node = {
                "node_id": db_node.id,
                "name": db_node.name,
                "description": db_node.description,
                "difficulty": db_node.difficulty,
                "estimated_time": db_node.estimated_time,
                "prerequisites": db_node.prerequisites or [],
                "bloom_level": 1,
                "keywords": db_node.tags or [],
            }

    if not rag_node and node_name:
        for domain in rag_service.data.get("knowledge_domains", []):
            for nid in domain.get("nodes", []):
                n = rag_service.get_node(nid)
                if n and (node_name in n.get("name", "") or n.get("name", "") in node_name):
                    rag_node = n
                    break
            if rag_node:
                break

    if not rag_node and node_name:
        for node in rag_service.data.get("nodes", []):
            keywords = node.get("keywords", [])
            if node_name in keywords:
                rag_node = node
                break

    if not rag_node:
        return ApiResponse(
            success=False,
            message=f"未找到知识点：{node_name}",
            data=None,
            error_code="NODE_NOT_FOUND",
        )

    prerequisites = rag_service.get_prerequisites(rag_node.get("node_id", node_name))
    siblings = rag_service.get_siblings_in_domain(rag_node.get("node_id", node_name))

    return ApiResponse(
        success=True,
        message="获取知识点详情成功",
        data={
            "node": rag_node,
            "prerequisites": prerequisites,
            "siblings": siblings,
        },
    )