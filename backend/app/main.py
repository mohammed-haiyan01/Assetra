import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse, JSONResponse
from starlette.requests import Request
from .database import engine, Base, SessionLocal
from .seed_data import (
    ensure_schema_upgraded,
    seed_database_if_empty,
    ensure_default_portfolio,
    ensure_default_time_activities,
    ensure_default_watchlist,
)
from .routers import assets, market, risk, simulations, scenarios, assistant, time_roi, ml, quotes, plans

# Upgrade schema cleanly if needed, then create tables
ensure_schema_upgraded(engine)
Base.metadata.create_all(bind=engine)

app = FastAPI(
    title="Assetra API",
    description="AI-Powered Multi-Asset Financial Analysis and Investment Simulation Platform (Educational & Decision Support)",
    version="2.0.0"
)

# Enable CORS for local React development
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include API Routers
app.include_router(assets.router)
app.include_router(market.router)
app.include_router(risk.router)
app.include_router(simulations.router)
app.include_router(scenarios.router)
app.include_router(assistant.router)
app.include_router(time_roi.router)
app.include_router(ml.router)
app.include_router(quotes.router)
app.include_router(plans.router)


@app.on_event("startup")
def on_startup():
    db = SessionLocal()
    try:
        seed_database_if_empty(db)
        ensure_default_portfolio(db)
        ensure_default_time_activities(db)
        ensure_default_watchlist(db)
    finally:
        db.close()


# Mount frontend dist static files
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
FRONTEND_DIST = os.path.abspath(os.path.join(BASE_DIR, "..", "..", "frontend", "dist"))
INDEX_FILE = os.path.join(FRONTEND_DIST, "index.html")

if os.path.exists(FRONTEND_DIST):
    @app.get("/assets", response_class=FileResponse)
    @app.get("/assets/", response_class=FileResponse)
    def serve_assets_spa_route():
        if os.path.exists(INDEX_FILE):
            return FileResponse(INDEX_FILE)
        return JSONResponse(status_code=404, content={"detail": "Not Found"})

    assets_dir = os.path.join(FRONTEND_DIST, "assets")
    if os.path.exists(assets_dir):
        app.mount("/assets", StaticFiles(directory=assets_dir), name="static-assets")

    @app.get("/", response_class=FileResponse)
    def serve_root():
        if os.path.exists(INDEX_FILE):
            return FileResponse(INDEX_FILE)
        return JSONResponse(content={"status": "Assetra API running. Frontend build pending."})

    @app.exception_handler(404)
    async def spa_404_handler(request: Request, exc):
        path = request.url.path
        if path.startswith(("/api", "/docs", "/openapi.json", "/redoc", "/assets/")):
            return JSONResponse(status_code=404, content={"detail": "Not Found"})
        if os.path.exists(INDEX_FILE):
            return FileResponse(INDEX_FILE)
        return JSONResponse(status_code=404, content={"detail": "Not Found"})
else:
    @app.get("/")
    def root():
        return {
            "platform": "Assetra — AI-Powered Financial Analysis Platform",
            "purpose": "Educational simulation & quantitative risk analytics",
            "status": "operational",
            "docs_url": "/docs"
        }
