from pydantic_settings import BaseSettings


class Settings(BaseSettings):
    DATABASE_URL: str = "sqlite:///./data/learning_platform.db"
    REDIS_URL: str = "redis://localhost:6379/0"
    MILVUS_HOST: str = "localhost"
    MILVUS_PORT: int = 19530
    PORT: int = 8006
    OPENAI_API_KEY: str = "your_api_key"
    QWEN_API_KEY: str = "your_api_key"
    DEEPSEEK_API_KEY: str = "your_api_key"
    DEEPSEEK_BASE_URL: str = "https://api.deepseek.com/v1"
    DEEPSEEK_MODEL: str = "deepseek-chat"
    MAIC_API_KEY: str = "your_api_key"
    MINERU_TOKEN: str = ""
    SECRET_KEY: str = "dev-secret-key-change-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 52560000  # 永久（约100年）

    # LLM 配置 - 默认使用免费的 GLM glm-4-flash（注册 open.bigmodel.cn 获取免费 key）
    LLM_API_KEY: str = "your_api_key"
    LLM_BASE_URL: str = "https://open.bigmodel.cn/api/paas/v4"
    LLM_MODEL: str = "glm-4-flash"
    # 视觉模型（图片答疑 OCR 用，需支持 image_url 多模态输入）
    VISION_MODEL: str = "glm-4v-flash"

    # OpenMAIC 地址（互动课堂由 OpenMAIC 生成）
    OPENMAIC_BASE_URL: str = "http://openmaic:3001"

    # 双模型容灾配置
    LLM_FALLBACK_API_KEY: str = ""
    LLM_FALLBACK_BASE_URL: str = ""
    LLM_FALLBACK_MODEL: str = "glm-4.5-flash"

    model_config = {"env_file": ".env", "env_file_encoding": "utf-8"}


settings = Settings()
