"""
security_service.py — Surveillance et riposte de sécurité ComeBuy.

Fonctions :
  - Journal des événements de sécurité (mémoire, 1000 derniers)
  - Détection de patterns d'attaque (injection SQL, XSS, traversal, bots)
  - Blocage temporaire des IP agressives (escalade : 10 fautes → ban 1h)
  - Alertes email admin (Gmail via la cascade email_service existante)
  - Rapport de sécurité quotidien envoyé au Gmail admin

Variables d'environnement :
  SECURITY_ALERTS_EMAIL   — destinataire des alertes (défaut: COMEBUY_ADMIN_EMAIL)
  SECURITY_REPORT_HOUR    — heure UTC du rapport quotidien (défaut: 6)
"""
import os
import re
import threading
from collections import defaultdict, deque
from datetime import datetime, timedelta
from typing import Optional

from app.core.config import settings

# ── Configuration ─────────────────────────────────────────────
ALERT_EMAIL   = os.environ.get("SECURITY_ALERTS_EMAIL", "") or settings.COMEBUY_ADMIN_EMAIL
REPORT_HOUR   = int(os.environ.get("SECURITY_REPORT_HOUR", "6"))
MAX_VIOLATIONS   = 10          # fautes avant bannissement temporaire
BAN_DURATION     = timedelta(hours=1)
LOGIN_FAIL_ALERT = 5           # alerte après N échecs de login consécutifs par IP

# ── Journal en mémoire ────────────────────────────────────────
_events: deque = deque(maxlen=1000)
_ip_violations: dict = defaultdict(int)
_ip_banned_until: dict = {}
_ip_login_fails: dict = defaultdict(int)
_last_alert: dict = {}   # anti-spam : 1 alerte par type toutes les 10 min par clé
_lock = threading.Lock()


# ── Patterns d'attaque ────────────────────────────────────────
_SQLI_RE = re.compile(
    r"(\bunion\b.*\bselect\b|\bselect\b.*\bfrom\b|\bdrop\b\s+\btable\b|\binsert\b.*\binto\b"
    r"|\bor\b\s+1\s*=\s*1|'\s*or\s*'|;\s*--|/\*.*\*/|\bsleep\s*\(|\bbenchmark\s*\()",
    re.IGNORECASE,
)
_XSS_RE = re.compile(
    r"(<script|<iframe|javascript:|onerror\s*=|onload\s*=|<img[^>]+src\s*=\s*[\"']?javascript)",
    re.IGNORECASE,
)
_TRAVERSAL_RE = re.compile(r"(\.\./|\.\.\\|%2e%2e|/etc/passwd|/proc/|c:\\windows|wp-config\.php)", re.IGNORECASE)
_BAD_BOT_RE = re.compile(r"(nikto|sqlmap|nmap|masscan|acunetix|nessus|wpscan|dirbuster|hydra)", re.IGNORECASE)


def analyser_requete(path: str, query: str, ua: str, body_hint: str = "") -> Optional[str]:
    """Retourne le type d'attaque détectée ou None."""
    hay = f"{path}?{query} {body_hint}"
    if _SQLI_RE.search(hay):      return "injection_sql"
    if _XSS_RE.search(hay):       return "xss"
    if _TRAVERSAL_RE.search(hay): return "path_traversal"
    if _BAD_BOT_RE.search(ua or ""): return "scanner_bot"
    return None


def _client_ip(request) -> str:
    fwd = request.headers.get("x-forwarded-for", "")
    if fwd:
        return fwd.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


def enregistrer_evenement(type_evt: str, ip: str, details: str, severite: str = "warning"):
    """Ajoute un événement au journal et déclenche une alerte si critique."""
    evt = {
        "ts": datetime.utcnow().isoformat() + "Z",
        "type": type_evt,
        "ip": ip,
        "severite": severite,
        "details": details[:400],
    }
    with _lock:
        _events.append(evt)
    print(f"[SECURITY] {severite.upper()} {type_evt} ip={ip} {details[:120]}")
    if severite == "critical":
        _alerte_email_throttle(type_evt, ip, details)


def est_banni(ip: str) -> bool:
    until = _ip_banned_until.get(ip)
    return bool(until and datetime.utcnow() < until)


def enregistrer_violation(ip: str, type_attaque: str, details: str) -> bool:
    """Comptabilise une faute ; retourne True si l'IP vient d'être bannie."""
    with _lock:
        _ip_violations[ip] += 1
        n = _ip_violations[ip]
    enregistrer_evenement(type_attaque, ip, f"{details} (faute #{n})",
                          "critical" if n >= MAX_VIOLATIONS else "warning")
    if n >= MAX_VIOLATIONS and not est_banni(ip):
        with _lock:
            _ip_banned_until[ip] = datetime.utcnow() + BAN_DURATION
        enregistrer_evenement("ip_bannie", ip, f"Bannie {BAN_DURATION} après {n} violations", "critical")
        _alerte_email_throttle("ip_bannie", ip,
                               f"IP bannie 1h après {n} tentatives d'attaque.")
        return True
    return False


def enregistrer_echec_login(ip: str, identifiant: str):
    """Trace un échec de connexion ; alerte l'admin après LOGIN_FAIL_ALERT échecs."""
    with _lock:
        _ip_login_fails[ip] += 1
        n = _ip_login_fails[ip]
    enregistrer_evenement("echec_login", ip, f"identifiant={identifiant[:60]} (échec #{n})",
                          "warning" if n < LOGIN_FAIL_ALERT else "critical")
    if n == LOGIN_FAIL_ALERT:
        _alerte_email_throttle("brute_force_login", ip,
                               f"{n} échecs de connexion consécutifs — possible brute force "
                               f"sur l'identifiant {identifiant[:40]}.")


def enregistrer_login_ok(ip: str):
    with _lock:
        _ip_login_fails.pop(ip, None)


def _alerte_email_throttle(cle: str, ip: str, message: str):
    """Envoie une alerte email, max 1 fois / 10 min / clé."""
    now = datetime.utcnow()
    with _lock:
        last = _last_alert.get(cle)
        if last and (now - last) < timedelta(minutes=10):
            return
        _last_alert[cle] = now
    threading.Thread(target=_envoyer_alerte, args=(cle, ip, message), daemon=True).start()


def _envoyer_alerte(cle: str, ip: str, message: str):
    if not ALERT_EMAIL:
        return
    try:
        from app.services.email_service import _send_email
        titre = "🚨 Alerte sécurité ComeBuy"
        html = f"""<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;padding:24px">
<h2 style="color:#B91C1C">🚨 Alerte sécurité — {cle}</h2>
<table style="border-collapse:collapse;font-size:14px">
  <tr><td style="padding:6px 12px;color:#666"><b>Type</b></td><td>{cle}</td></tr>
  <tr><td style="padding:6px 12px;color:#666"><b>IP</b></td><td>{ip}</td></tr>
  <tr><td style="padding:6px 12px;color:#666"><b>Heure UTC</b></td><td>{datetime.utcnow().isoformat()}</td></tr>
</table>
<p style="background:#FEF2F2;border-left:4px solid #B91C1C;padding:12px;margin-top:16px">{message}</p>
<p style="color:#888;font-size:12px">Rapport complet : endpoint /api/admin/securite/rapport (admin)</p>
</body></html>"""
        _send_email(ALERT_EMAIL, f"[ComeBuy] 🚨 Alerte sécurité : {cle}", html)
    except Exception as e:
        print(f"[SECURITY ALERT ERR] {e}")


# ── Rapport quotidien ─────────────────────────────────────────
def rapport_securite() -> dict:
    """Résumé des événements des dernières 24h."""
    seuil = datetime.utcnow() - timedelta(hours=24)
    with _lock:
        recents = [e for e in _events if e["ts"] >= seuil.isoformat()]
        bannies = {ip: u.isoformat() for ip, u in _ip_banned_until.items()
                   if datetime.utcnow() < u}
    par_type = defaultdict(int)
    ips = defaultdict(int)
    for e in recents:
        par_type[e["type"]] += 1
        ips[e["ip"]] += 1
    top_ips = sorted(ips.items(), key=lambda x: -x[1])[:10]
    return {
        "periode_h": 24,
        "total_evenements": len(recents),
        "par_type": dict(par_type),
        "ip_suspectes": [{"ip": i, "events": n} for i, n in top_ips],
        "ip_bannies": bannies,
        "genere_le": datetime.utcnow().isoformat() + "Z",
    }


def envoyer_rapport_quotidien():
    """Envoie le rapport de sécurité au Gmail admin."""
    if not ALERT_EMAIL:
        return {"success": False, "error": "Pas d'email admin"}
    r = rapport_securite()
    lignes = "".join(
        f"<tr><td style='padding:4px 12px'>{t}</td><td style='padding:4px 12px;text-align:right'><b>{n}</b></td></tr>"
        for t, n in r["par_type"].items()) or "<tr><td colspan='2' style='padding:8px'>Aucun événement 🎉</td></tr>"
    ips = "".join(f"<li>{x['ip']} — {x['events']} événements</li>" for x in r["ip_suspectes"]) or "<li>Aucune</li>"
    html = f"""<!DOCTYPE html><html><body style="font-family:Arial,sans-serif;padding:24px">
<h2 style="color:#1E3A5F">🛡️ Rapport sécurité ComeBuy — {r['periode_h']}h</h2>
<p><b>{r['total_evenements']}</b> événements détectés · <b>{len(r['ip_bannies'])}</b> IP bannies</p>
<table style="border:1px solid #ddd;border-collapse:collapse">{lignes}</table>
<h3 style="color:#1E3A5F;margin-top:20px">IP les plus actives</h3><ul>{ips}</ul>
<p style="color:#888;font-size:12px">Généré le {r['genere_le']}</p>
</body></html>"""
    from app.services.email_service import _send_email
    return _send_email(ALERT_EMAIL, f"[ComeBuy] 🛡️ Rapport sécurité quotidien", html)


def _boucle_rapport():
    """Thread daemon : rapport quotidien à REPORT_HOUR UTC."""
    while True:
        now = datetime.utcnow()
        cible = now.replace(hour=REPORT_HOUR, minute=0, second=0, microsecond=0)
        if cible <= now:
            cible += timedelta(days=1)
        threading.Event().wait((cible - now).total_seconds())
        try:
            envoyer_rapport_quotidien()
        except Exception as e:
            print(f"[SECURITY REPORT ERR] {e}")


def demarrer_surveillance():
    threading.Thread(target=_boucle_rapport, daemon=True).start()
    print(f"[SECURITY] Surveillance active — alertes -> {ALERT_EMAIL or 'NON CONFIGURÉ'}")
