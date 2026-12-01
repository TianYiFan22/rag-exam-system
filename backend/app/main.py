import logging
from pathlib import Path

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import BASE_DIR, settings
from .database import SessionLocal, init_db
from .routers import auth, courses, exams, generation, knowledge, papers, questions, stats
from .seed import bootstrap_admin, seed_if_empty

logger = logging.getLogger("uvicorn.error")

_docs_enabled = settings.enable_docs
app = FastAPI(
    title=settings.app_name,
    version="1.0.0",
    docs_url="/docs" if _docs_enabled else None,
    redoc_url="/redoc" if _docs_enabled else None,
    openapi_url="/openapi.json" if _docs_enabled else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.add_middleware(GZipMiddleware, minimum_size=1024)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    path = request.url.path
    # 静态资源禁用 Range，避免移动端分段请求绕过 gzip
    if path.startswith("/assets/") and "range" in request.headers:
        request.scope["headers"] = [
            (key, value) for key, value in request.scope["headers"] if key.lower() != b"range"
        ]
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "SAMEORIGIN")
    response.headers.setdefault("Referrer-Policy", "same-origin")
    if path.startswith("/assets/"):
        response.headers["Cache-Control"] = "public, max-age=31536000, immutable"
        response.headers["Accept-Ranges"] = "none"
    elif not path.startswith("/api/"):
        response.headers.setdefault("Cache-Control", "no-cache")
    return response


app.include_router(auth.router)
app.include_router(courses.router)
app.include_router(knowledge.router)
app.include_router(generation.router)
app.include_router(questions.router)
app.include_router(questions.tag_router)
app.include_router(papers.router)
app.include_router(exams.router)
app.include_router(exams.attempt_router)
app.include_router(stats.router)


@app.on_event("startup")
def on_startup() -> None:
    settings.ensure_dirs()
    init_db()

    logger.info("数据库后端: %s", settings.database_backend)
    for warning in settings.config_warnings():
        logger.warning("[配置风险] %s", warning)

    db = SessionLocal()
    try:
        if settings.seed_demo_data:
            seed_if_empty(db)
        bootstrap_admin(db)
    finally:
        db.close()


@app.get("/api/health")
def health():
    return {
        "status": "ok",
        "app": settings.app_name,
        "env": settings.app_env,
        "database": settings.database_backend,
        "llm_enabled": settings.llm_enabled,
    }


DIST_DIR = BASE_DIR.parent / "frontend" / "dist"
if DIST_DIR.exists() and (DIST_DIR / "assets").exists():
    app.mount(
        "/assets",
        StaticFiles(directory=str(DIST_DIR / "assets")),
        name="assets",
    )


@app.get("/{full_path:path}", include_in_schema=False)
def spa(full_path: str):
    if full_path.startswith("api/"):
        raise HTTPException(status_code=404, detail="接口不存在")
    if not settings.enable_docs and full_path.strip("/") in {"docs", "redoc", "openapi.json"}:
        raise HTTPException(status_code=404, detail="接口文档已关闭")
    dist_root = DIST_DIR.resolve()
    index_file = dist_root / "index.html"
    if not index_file.is_file():
        raise HTTPException(
            status_code=404,
            detail="前端尚未构建，请先在 frontend 目录执行 npm install && npm run build",
        )
    candidate = (dist_root / full_path).resolve()
    try:
        candidate.relative_to(dist_root)
    except ValueError:
        raise HTTPException(status_code=404, detail="资源不存在")
    if full_path and candidate.is_file():
        return FileResponse(str(candidate))
    return FileResponse(str(index_file))
