import os
from pathlib import Path
from urllib.parse import quote_plus

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def _env_bool(name: str, default: bool = False) -> bool:
    value = os.getenv(name)
    if value is None or value.strip() == "":
        return default
    return value.strip().lower() in {"1", "true", "yes", "on"}


class Settings:
    """集中管理后端配置，敏感信息通过环境变量注入。"""

    app_name = "智卷 · RAG 智能题库与在线考试系统"

    # 运行环境：development / production
    app_env = os.getenv("APP_ENV", "development").strip().lower()

    data_dir = Path(os.getenv("DATA_DIR", str(BASE_DIR / "data")))
    upload_dir = data_dir / "uploads"
    db_path = data_dir / "app.db"

    # ---- 数据库 ----
    # 优先级：DATABASE_URL > DB_* 组合 > 本地 SQLite
    database_url = os.getenv("DATABASE_URL", "").strip()
    db_host = os.getenv("DB_HOST", "").strip()
    db_port = int(os.getenv("DB_PORT", "3306"))
    db_user = os.getenv("DB_USER", "root")
    db_password = os.getenv("DB_PASSWORD", "")
    db_name = os.getenv("DB_NAME", "zhijuan")
    db_pool_size = int(os.getenv("DB_POOL_SIZE", "10"))
    db_max_overflow = int(os.getenv("DB_MAX_OVERFLOW", "20"))
    db_pool_recycle = int(os.getenv("DB_POOL_RECYCLE", "3600"))
    db_echo = _env_bool("DB_ECHO", False)

    # ---- 鉴权 ----
    secret_key = os.getenv("SECRET_KEY", "zhijuan-dev-secret-please-change")
    jwt_algorithm = "HS256"
    token_expire_minutes = int(os.getenv("TOKEN_EXPIRE_MINUTES", "720"))

    # ---- 跨域 ----
    cors_origins_raw = os.getenv(
        "CORS_ORIGINS",
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:8000,http://127.0.0.1:8000",
    )

    # ---- 运行开关 ----
    enable_docs = _env_bool("ENABLE_DOCS", app_env != "production")
    seed_demo_data = _env_bool("SEED_DEMO_DATA", app_env != "production")

    # 生产环境首次启动时用于创建管理员账号（留空则不创建）
    admin_username = os.getenv("ADMIN_USERNAME", "").strip()
    admin_password = os.getenv("ADMIN_PASSWORD", "").strip()
    admin_name = os.getenv("ADMIN_NAME", "系统管理员").strip() or "系统管理员"

    # 兼容 OpenAI 协议的大模型服务（DeepSeek / 通义千问 / OpenAI 等均可）
    llm_base_url = os.getenv("LLM_BASE_URL", "https://api.deepseek.com/v1").rstrip("/")
    llm_api_key = os.getenv("LLM_API_KEY", "").strip()
    llm_model = os.getenv("LLM_MODEL", "deepseek-chat")
    llm_timeout = float(os.getenv("LLM_TIMEOUT", "120"))

    # 本地向量化维度（哈希向量，无需下载模型即可离线运行）
    embedding_dim = int(os.getenv("EMBEDDING_DIM", "1024"))

    # 文本分块参数
    chunk_size = int(os.getenv("CHUNK_SIZE", "520"))
    chunk_overlap = int(os.getenv("CHUNK_OVERLAP", "100"))

    max_upload_mb = int(os.getenv("MAX_UPLOAD_MB", "30"))

    @property
    def is_production(self) -> bool:
        return self.app_env in {"prod", "production"}

    @property
    def sqlalchemy_url(self) -> str:
        """根据环境变量生成 SQLAlchemy 连接串。"""
        if self.database_url:
            return self.database_url
        if self.db_host:
            user = quote_plus(self.db_user)
            password = quote_plus(self.db_password)
            return (
                f"mysql+pymysql://{user}:{password}@{self.db_host}:{self.db_port}"
                f"/{self.db_name}?charset=utf8mb4"
            )
        return f"sqlite:///{self.db_path}"

    @property
    def database_backend(self) -> str:
        url = self.sqlalchemy_url
        if url.startswith("sqlite"):
            return "sqlite"
        return url.split(":", 1)[0]

    @property
    def cors_origins(self) -> list[str]:
        origins = [item.strip() for item in self.cors_origins_raw.split(",") if item.strip()]
        return origins or ["http://localhost:5173", "http://127.0.0.1:8000"]

    @property
    def secret_key_is_default(self) -> bool:
        return self.secret_key == "zhijuan-dev-secret-please-change" or len(self.secret_key) < 16

    @property
    def llm_enabled(self) -> bool:
        return bool(self.llm_api_key)

    def config_warnings(self) -> list[str]:
        """返回生产环境下的风险提示，供启动日志输出。"""
        warnings: list[str] = []
        if self.is_production and self.secret_key_is_default:
            warnings.append("SECRET_KEY 未更换或长度不足 16 位，请立即在 .env 中设置随机长字符串")
        if self.is_production and "*" in self.cors_origins:
            warnings.append("CORS_ORIGINS 配置为 *，生产环境建议改为具体域名")
        if self.is_production and self.seed_demo_data:
            warnings.append("生产环境仍开启了 SEED_DEMO_DATA，将写入演示账号与数据")
        return warnings

    def ensure_dirs(self) -> None:
        self.data_dir.mkdir(parents=True, exist_ok=True)
        self.upload_dir.mkdir(parents=True, exist_ok=True)


settings = Settings()
