"""
security_middleware.py — Bouclier HTTP ComeBuy.

  - SecurityHeadersMiddleware : headers de protection sur chaque réponse
  - AttackShieldMiddleware    : scanne chaque requête (SQLi/XSS/traversal/bots),
                              bloque les IP bannies, comptabilise les violations
"""
import re
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import JSONResponse

from app.services.security_service import (
    analyser_requete, est_banni, enregistrer_violation, _client_ip,
)

# Chemins jamais suspects (docs, health, webhooks externes)
_EXEMPT_PREFIXES = ("/docs", "/redoc", "/openapi.json", "/health", "/api/webhooks/")
# Requêtes mutantes : on scanne aussi un extrait du corps (champs texte)
_BODY_SCAN_METHODS = {"POST", "PUT", "PATCH"}
_BODY_SCAN_MAX = 2000  # octets analysés pour détecter les patterns d'attaque
# Chemins typiques de reconnaissance/scanner → 404 compte comme violation
_PROBE_RE = re.compile(
    r"(wp-admin|wp-login|wp-content|\.env|\.git|\.aws|\.ssh|phpmyadmin|xmlrpc\.php"
    r"|/cgi-bin|/config\.|/backup|/admin\.php|\.sql$|\.bak$|\.old$|\.zip$)",
    re.IGNORECASE,
)


class SecurityHeadersMiddleware(BaseHTTPMiddleware):
    """Ajoute les headers de durcissement HTTP sur chaque réponse."""

    async def dispatch(self, request, call_next):
        resp = await call_next(request)
        resp.headers["X-Content-Type-Options"] = "nosniff"
        resp.headers["X-Frame-Options"] = "DENY"
        resp.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
        resp.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        resp.headers["X-XSS-Protection"] = "0"  # remplacé par CSP moderne
        resp.headers["Strict-Transport-Security"] = "max-age=31536000; includeSubDomains"
        # Pas de Server header → moins d'info pour un attaquant
        if "server" in resp.headers:
            del resp.headers["server"]
        return resp


class AttackShieldMiddleware(BaseHTTPMiddleware):
    """Analyse chaque requête et bloque les patterns d'attaque connus."""

    async def dispatch(self, request, call_next):
        ip = _client_ip(request)

        if est_banni(ip):
            return JSONResponse({"detail": "Accès refusé"}, status_code=403)

        path = request.url.path
        if not any(path.startswith(p) for p in _EXEMPT_PREFIXES):
            query = str(request.url.query or "")
            ua = request.headers.get("user-agent", "")

            body_hint = ""
            if request.method in _BODY_SCAN_METHODS:
                try:
                    body = await request.body()
                    body_hint = body[:_BODY_SCAN_MAX].decode("utf-8", errors="ignore")
                except Exception:
                    pass

            attaque = analyser_requete(path, query, ua, body_hint)
            if attaque:
                enregistrer_violation(ip, attaque, f"{request.method} {path}?{query[:150]}")
                return JSONResponse({"detail": "Requête rejetée"}, status_code=403)

        resp = await call_next(request)

        # Surveiller les scans : 404 sur chemins de reconnaissance = sondage
        if resp.status_code == 404 and _PROBE_RE.search(path):
            enregistrer_violation(ip, "scan_probe", f"{request.method} {path}")

        return resp
