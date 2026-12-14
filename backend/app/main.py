import os
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from app.core.config import settings
from app.api.auth import router as auth_router, limiter
from app.api.routes import cat_router, tem_router, adr_router, fav_router, cmd_router, fid_router, notif_router, admin_router, liv_router, config_router
from app.core.security_middleware import SecurityHeadersMiddleware, AttackShieldMiddleware
from app.services.security_service import demarrer_surveillance
from app.api.routes_extra import (
    zones_router, suggest_router,
    admin_suggest_router, admin_prix_router, admin_zones_router, admin_seed_router,
    panier_router, upload_router, seo_router
)
from app.api.webhooks import webhook_router

app = FastAPI(title="ComeBuy / Marché·CM API", version="2.0.0", docs_url="/docs", redoc_url="/redoc")
app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

# Bouclier sécurité : headers durcis + détection d'attaques par requête
app.add_middleware(SecurityHeadersMiddleware)
app.add_middleware(AttackShieldMiddleware)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)

for r in [
    auth_router, cat_router, tem_router, adr_router, fav_router, cmd_router,
    fid_router, notif_router, admin_router, liv_router,
    zones_router, suggest_router,
    admin_suggest_router, admin_prix_router, admin_zones_router, admin_seed_router,
    panier_router, webhook_router, upload_router, seo_router, config_router,
]:
    app.include_router(r, prefix="/api")

# Surveillance sécurité : rapport quotidien Gmail admin
demarrer_surveillance()

UPLOADS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "uploads")
os.makedirs(UPLOADS_DIR, exist_ok=True)
app.mount("/uploads", StaticFiles(directory=UPLOADS_DIR), name="uploads")

STATIC_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "static")
os.makedirs(STATIC_DIR, exist_ok=True)
app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")

@app.get("/")
def root(): return {"app": "Marché en Ligne", "version": "2.0.0", "docs": "/docs"}

@app.get("/health")
def health(): return {"status": "ok"}
