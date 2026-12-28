from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.db.session import engine, Base
from app.api.v1 import auth, portrait, portrait_chat, path, path_chat, resources, tutor, assessment, knowledge_graph, graph, voice, code_executor, classroom, agent_tutor, admin_stats


from app.core.logging_config import setup_logging

setup_logging()

@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _seed_data()
    print("[Main] 后端已启动. OpenMAIC 请手动启动: cd OpenMAIC && npx pnpm dev")
    yield


def _seed_data():
    """Seed initial knowledge graph data if empty."""
    from app.db.session import SessionLocal
    from app.models.knowledge import KnowledgeNode

    db = SessionLocal()
    try:
        if db.query(KnowledgeNode).count() > 0:
            return

        nodes = [
            KnowledgeNode(id="kn_001", name="Python编程基础", description="Python语法、数据类型、控制流", course="ml", difficulty=1, estimated_time=45, prerequisites=[], tags=["python", "编程", "语法"]),
            KnowledgeNode(id="kn_002", name="NumPy与Pandas", description="数值计算和数据处理库", course="ml", difficulty=2, estimated_time=60, prerequisites=["kn_001"], tags=["numpy", "pandas", "数据处理"]),
            KnowledgeNode(id="kn_003", name="数据挖掘导论", description="数据挖掘基本概念、CRISP-DM流程", course="dm", difficulty=1, estimated_time=30, prerequisites=[], tags=["数据挖掘", "crisp-dm", "概念"]),
            KnowledgeNode(id="kn_004", name="数据预处理", description="数据清洗、特征工程、降维", course="dm", difficulty=2, estimated_time=60, prerequisites=["kn_003", "kn_002"], tags=["数据清洗", "特征工程", "降维"]),
            KnowledgeNode(id="kn_005", name="统计学基础", description="描述统计、推断统计、概率分布", course="ml", difficulty=2, estimated_time=45, prerequisites=[], tags=["统计学", "概率", "分布"]),
            KnowledgeNode(id="kn_006", name="线性回归", description="简单线性回归、多元线性回归、正则化", course="ml", difficulty=2, estimated_time=50, prerequisites=["kn_005"], tags=["线性回归", "正则化", "回归分析"]),
            KnowledgeNode(id="kn_007", name="逻辑回归", description="二分类、多分类、决策边界", course="ml", difficulty=3, estimated_time=50, prerequisites=["kn_006"], tags=["逻辑回归", "分类", "sigmoid"]),
            KnowledgeNode(id="kn_008", name="决策树", description="ID3、C4.5、CART、剪枝", course="ml", difficulty=3, estimated_time=45, prerequisites=["kn_006"], tags=["决策树", "信息增益", "剪枝"]),
            KnowledgeNode(id="kn_009", name="支持向量机", description="最大间隔、核函数、软间隔", course="ml", difficulty=4, estimated_time=55, prerequisites=["kn_006"], tags=["svm", "核函数", "分类器"]),
            KnowledgeNode(id="kn_010", name="集成学习", description="Bagging、Boosting、Stacking", course="ml", difficulty=3, estimated_time=50, prerequisites=["kn_008"], tags=["集成学习", "bagging", "boosting"]),
            KnowledgeNode(id="kn_011", name="聚类分析", description="K-Means、层次聚类、DBSCAN", course="dm", difficulty=3, estimated_time=50, prerequisites=["kn_004", "kn_005"], tags=["聚类", "k-means", "dbscan"]),
            KnowledgeNode(id="kn_012", name="关联规则挖掘", description="Apriori、FP-Growth、关联规则评估", course="dm", difficulty=3, estimated_time=45, prerequisites=["kn_004"], tags=["关联规则", "apriori", "fp-growth"]),
            KnowledgeNode(id="kn_013", name="神经网络基础", description="感知机、激活函数、反向传播", course="ml", difficulty=3, estimated_time=60, prerequisites=["kn_005", "kn_001"], tags=["神经网络", "反向传播", "激活函数"]),
            KnowledgeNode(id="kn_014", name="卷积神经网络", description="卷积层、池化层、经典架构", course="ml", difficulty=4, estimated_time=55, prerequisites=["kn_013"], tags=["cnn", "卷积", "图像识别"]),
            KnowledgeNode(id="kn_015", name="循环神经网络", description="RNN、LSTM、GRU", course="ml", difficulty=4, estimated_time=50, prerequisites=["kn_013"], tags=["rnn", "lstm", "序列数据"]),
            KnowledgeNode(id="kn_016", name="模型评估与调优", description="交叉验证、超参数调优、模型选择", course="ml", difficulty=3, estimated_time=45, prerequisites=["kn_006"], tags=["交叉验证", "超参数", "模型评估"]),
        ]
        for node in nodes:
            db.add(node)
        db.commit()
    finally:
        db.close()


app = FastAPI(
    title="个性化学习路径规划系统 API",
    description="基于多智能体架构的个性化学习路径规划系统",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Request logging middleware
@app.middleware("http")
async def log_requests(request, call_next):
    print(f"[REQUEST] {request.method} {request.url.path}")
    try:
        response = await call_next(request)
        print(f"[RESPONSE] {response.status_code}")
        return response
    except Exception as e:
        print(f"[ERROR] {request.method} {request.url.path}: {str(e)}")
        import traceback
        traceback.print_exc()
        raise

# Register routers
app.include_router(auth.router, prefix="/api/v1")
app.include_router(portrait.router, prefix="/api/v1/portraits")
app.include_router(portrait_chat.router, prefix="/api/v1/portraits")
app.include_router(path.router, prefix="/api/v1")
app.include_router(path_chat.router, prefix="/api/v1/paths")
app.include_router(resources.router, prefix="/api/v1")
app.include_router(tutor.router, prefix="/api/v1")
app.include_router(assessment.router, prefix="/api/v1/assessments", tags=["学习评估"])
app.include_router(knowledge_graph.router, prefix="/api/v1")
app.include_router(classroom.router, prefix="/api/v1/classroom")
app.include_router(graph.router, prefix="/api/v1/graph")
app.include_router(voice.router, prefix="/api/v1")
app.include_router(code_executor.router, prefix="/api/v1")
app.include_router(agent_tutor.router, prefix="/api/v1")
app.include_router(admin_stats.router, prefix="/api/v1/admin")


@app.get("/")
def root():
    return {"message": "个性化学习路径规划系统 API", "version": "1.0.0"}


@app.get("/health")
def health():
    return {"status": "ok"}
