"""
Service d'envoi d'emails via Gmail SMTP (primaire) + CodingMailer (fallback).
Gère : OTP inscription/reset, email de bienvenue, facture de commande.

Variables d'environnement requises :
  GMAIL_USER          — Adresse Gmail expéditrice (ex: comebuy237@gmail.com)
  GMAIL_APP_PASSWORD  — Mot de passe d'application Google (16 caractères)
  CODINGMAILER_URL    — URL du mailer fallback (optionnel)
  COMEBUY_ADMIN_EMAIL — Email admin (ex: comebuy237@gmail.com)
"""
import os
import re
import html
import httpx
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText
from datetime import datetime

from app.core.config import settings

# settings lit .env ET les variables d'environnement (Render) — contrairement à
# os.environ, les valeurs du .env local sont donc bien prises en compte.
MAILER_URL      = settings.CODINGMAILER_URL
ADMIN_EMAIL     = settings.COMEBUY_ADMIN_EMAIL
GMAIL_USER      = settings.GMAIL_USER
GMAIL_PASSWORD  = settings.GMAIL_APP_PASSWORD
RESEND_API_KEY  = settings.RESEND_API_KEY
RESEND_URL      = "https://api.resend.com/emails"
BREVO_API_KEY   = settings.BREVO_API_KEY
BREVO_URL       = "https://api.brevo.com/v3/smtp/email"
BREVO_SENDER    = settings.BREVO_SENDER_EMAIL

EMAIL_RE = re.compile(r"^[a-zA-Z0-9._%+\-]+@[a-zA-Z0-9.\-]+\.[a-zA-Z]{2,}$")

# ── Sécurité ──────────────────────────────────────────────────
def _s(text: str, max_len: int = 300) -> str:
    """Sanitise une chaîne : échappe le HTML, tronque, supprime les espaces."""
    return html.escape(str(text or "").strip()[:max_len])

def is_valid_email(email: str) -> bool:
    return bool(EMAIL_RE.match((email or "").strip()))


# ── Templates HTML ────────────────────────────────────────────
_BASE_STYLE = """
<style>
  body{font-family:'Segoe UI',Arial,sans-serif;background:#f4f5f7;margin:0;padding:0}
  .wrap{max-width:520px;margin:30px auto;background:#fff;border-radius:12px;
        box-shadow:0 2px 12px rgba(0,0,0,.08);overflow:hidden}
  .header{background:#1E3A5F;padding:28px 32px;text-align:center}
  .header h1{color:#fff;font-size:22px;margin:0;letter-spacing:2px}
  .header span{color:#F59E0B;font-weight:700}
  .body{padding:32px}
  .otp-box{background:#F0F7FF;border:2px dashed #2E6DA4;border-radius:10px;
           text-align:center;padding:20px;margin:20px 0}
  .otp-code{font-size:42px;font-weight:900;letter-spacing:10px;color:#1E3A5F}
  .otp-note{font-size:12px;color:#6B7280;margin-top:8px}
  .info-row{display:flex;justify-content:space-between;padding:8px 0;
            border-bottom:1px solid #F3F4F6;font-size:14px}
  .info-label{color:#6B7280;font-weight:600}
  .info-val{color:#1E3A5F;font-weight:700}
  .btn{display:inline-block;background:#1E3A5F;color:#fff!important;padding:12px 28px;
       border-radius:8px;text-decoration:none;font-weight:700;margin-top:16px}
  .footer{background:#F9FAFB;text-align:center;padding:16px 32px;
          font-size:11px;color:#9CA3AF;border-top:1px solid #F3F4F6}
  .badge{display:inline-block;background:#FEF3C7;color:#92400E;padding:2px 10px;
         border-radius:20px;font-size:11px;font-weight:700}
  .warn{background:#FFF7ED;border-left:4px solid #F59E0B;padding:12px;
        border-radius:0 8px 8px 0;margin:16px 0;font-size:13px;color:#92400E}
  .total{font-size:22px;font-weight:900;color:#1E3A5F;text-align:right;margin:16px 0}
</style>
"""

def _header(subtitle: str = "") -> str:
    return f"""
<div class="header">
  <h1>COME<span>BUY</span></h1>
  {f'<p style="color:#fff;opacity:.7;margin:4px 0 0;font-size:13px">{_s(subtitle)}</p>' if subtitle else ''}
</div>"""

def _footer() -> str:
    year = datetime.utcnow().year
    return f"""
<div class="footer">
  © {year} ComeBuy — Marché Camerounais en ligne<br>
  Yaoundé, Cameroun · <a href="mailto:{ADMIN_EMAIL}" style="color:#9CA3AF">{ADMIN_EMAIL}</a><br>
  <span style="color:#D1D5DB">Ne répondez pas à cet e-mail automatique.</span>
</div>"""


def _html_otp(otp: str, nom: str, contexte: str = "inscription") -> str:
    nom_safe = _s(nom) or "cher(e) utilisateur(trice)"
    if contexte == "reset":
        titre   = "Réinitialisation de mot de passe"
        intro   = f"Vous avez demandé la réinitialisation de votre mot de passe ComeBuy."
        action  = "Utilisez ce code pour créer un nouveau mot de passe."
    else:
        titre   = "Vérification de votre compte"
        intro   = f"Merci de rejoindre ComeBuy, <strong>{nom_safe}</strong> !"
        action  = "Entrez ce code dans l'application pour activer votre compte."

    return f"""<!DOCTYPE html><html><head><meta charset="UTF-8">{_BASE_STYLE}</head>
<body><div class="wrap">
  {_header(titre)}
  <div class="body">
    <p style="font-size:15px;color:#374151">{intro}</p>
    <div class="otp-box">
      <div style="font-size:12px;color:#6B7280;margin-bottom:8px;text-transform:uppercase;letter-spacing:1px">Votre code OTP</div>
      <div class="otp-code">{_s(otp, 6)}</div>
      <div class="otp-note">⏱ Valable <strong>5 minutes</strong> · Usage unique</div>
    </div>
    <p style="font-size:13px;color:#6B7280">{action}</p>
    <div class="warn">
      🔒 <strong>Ne partagez jamais ce code.</strong> ComeBuy ne vous le demandera jamais par téléphone ou SMS.
    </div>
  </div>
  {_footer()}
</div></body></html>"""


def _html_welcome(nom: str, telephone: str, role: str, mot_de_passe: str = None) -> str:
    nom_safe   = _s(nom) or "Nouvel utilisateur"
    role_label = {"client": "Client", "livreur": "Livreur Partenaire",
                  "agent": "Agent commercial", "admin": "Administrateur",
                  "super_admin": "Super administrateur"}.get(role, role.capitalize())
    role_emoji = {"client": "🛒", "livreur": "🛵", "agent": "🏪",
                  "admin": "🛡️", "super_admin": "🛡️"}.get(role, "🛒")
    if role == "client":
        role_msg = '<p style="font-size:13px;color:#374151">🛒 Parcourez notre catalogue et passez votre première commande dès maintenant !</p>'
    elif role == "agent":
        role_msg = "<p style=\"font-size:13px;color:#374151\">🏪 Bienvenue dans l'équipe ! Connectez-vous à votre tableau de bord pour gérer les commandes de votre point d'achat.</p>"
    elif role == "livreur":
        role_msg = "<p style=\"font-size:13px;color:#374151\">🛵 Bienvenue dans l'équipe ! Connectez-vous sur l'app pour recevoir vos premières missions de livraison.</p>"
    else:
        role_msg = "<p style=\"font-size:13px;color:#374151\">🛡️ Bienvenue dans l'équipe ! Connectez-vous à l'administration pour gérer la plateforme.</p>"
    tel_safe = _s(telephone)
    creds_block = ""
    if mot_de_passe:
        creds_block = f"""
    <div style="background:#FEF3C7;border:1px solid #F59E0B33;border-radius:10px;padding:16px;margin:16px 0">
      <p style="font-size:13px;font-weight:700;color:#92400E;margin:0 0 8px">🔑 Vos identifiants de connexion</p>
      <div class="info-row"><span class="info-label">Identifiant</span><span class="info-val">{tel_safe}</span></div>
      <div class="info-row" style="border:none"><span class="info-label">Mot de passe</span>
        <span class="info-val" style="font-family:monospace">{_s(mot_de_passe)}</span></div>
      <p style="font-size:11px;color:#92400E;margin:8px 0 0">Conservez-les précieusement et changez votre mot de passe dans vos paramètres après la première connexion.</p>
    </div>"""
    return f"""<!DOCTYPE html><html><head><meta charset="UTF-8">{_BASE_STYLE}</head>
<body><div class="wrap">
  {_header("Bienvenue dans la famille ComeBuy !")}
  <div class="body">
    <p style="font-size:15px;color:#374151">Bonjour <strong>{nom_safe}</strong>,</p>
    <p style="color:#6B7280;font-size:14px">
      Votre compte ComeBuy a été créé avec succès. Voici un résumé de votre profil :
    </p>
    <div style="background:#F9FAFB;border-radius:10px;padding:16px;margin:16px 0">
      <div class="info-row"><span class="info-label">Nom complet</span><span class="info-val">{nom_safe}</span></div>
      <div class="info-row"><span class="info-label">Téléphone</span><span class="info-val">{tel_safe}</span></div>
      <div class="info-row" style="border:none"><span class="info-label">Rôle</span>
        <span class="badge">{role_emoji} {role_label}</span>
      </div>
    </div>
    {creds_block}
    {role_msg}
    <a href="{settings.FRONTEND_URL}" class="btn">Accéder à ComeBuy →</a>
  </div>
  {_footer()}
</div></body></html>"""


def _html_invoice(nom: str, numero: str, lignes: list, sous_total: int,
                  frais_livraison: int, total: int, adresse: str,
                  creneau: str, date_livraison: str, frais_courses: int = 0) -> str:
    nom_safe    = _s(nom) or "Client"
    num_safe    = _s(numero)
    adr_safe    = _s(adresse)
    cren_safe   = _s(creneau).replace("_", " ")
    date_safe   = _s(date_livraison)

    rows = ""
    for l in lignes:
        rows += f"""
        <tr>
          <td style="padding:8px 4px;color:#374151">{_s(l.get('nom',''))}</td>
          <td style="padding:8px 4px;text-align:center;color:#374151">{l.get('quantite',1)}</td>
          <td style="padding:8px 4px;text-align:right;color:#1E3A5F;font-weight:700">
            {l.get('prix_total',0):,} F
          </td>
        </tr>"""

    return f"""<!DOCTYPE html><html><head><meta charset="UTF-8">{_BASE_STYLE}
    <style>table{{width:100%;border-collapse:collapse}}
    th{{background:#F3F4F6;padding:8px 4px;text-align:left;font-size:12px;color:#6B7280;text-transform:uppercase}}</style>
    </head>
<body><div class="wrap">
  {_header("Confirmation & Facture de commande")}
  <div class="body">
    <p style="font-size:15px;color:#374151">Bonjour <strong>{nom_safe}</strong>,</p>
    <p style="color:#6B7280;font-size:14px">
      Votre commande <strong>#{num_safe}</strong> a bien été enregistrée. Voici votre récapitulatif :
    </p>
    <div style="background:#F9FAFB;border-radius:10px;padding:16px;margin:16px 0">
      <div class="info-row"><span class="info-label">N° Commande</span><span class="info-val">#{num_safe}</span></div>
      <div class="info-row"><span class="info-label">Livraison le</span><span class="info-val">{date_safe}</span></div>
      <div class="info-row"><span class="info-label">Créneau</span><span class="info-val">{cren_safe}</span></div>
      <div class="info-row" style="border:none"><span class="info-label">Adresse</span><span class="info-val">{adr_safe}</span></div>
    </div>
    <table>
      <thead><tr>
        <th>Produit</th><th style="text-align:center">Qté</th><th style="text-align:right">Montant</th>
      </tr></thead>
      <tbody>{rows}</tbody>
    </table>
    <div style="border-top:2px solid #F3F4F6;margin-top:12px;padding-top:12px">
      <div class="info-row"><span class="info-label">Sous-total</span><span class="info-val">{sous_total:,} FCFA</span></div>
      <div class="info-row"><span class="info-label">Frais de livraison</span><span class="info-val">{frais_livraison:,} FCFA</span></div>
      {f'<div class="info-row"><span class="info-label">Frais de courses au marché</span><span class="info-val">{frais_courses:,} FCFA</span></div>' if frais_courses else ''}
      <div class="total">Total : {total:,} FCFA</div>
    </div>
    <div class="warn" style="background:#F0FDF4;border-color:#16A34A;color:#166534">
      ✅ Nous préparons votre commande. Vous serez notifié(e) à chaque étape.
    </div>
    <a href="{settings.FRONTEND_URL}/commandes" class="btn">Suivre ma commande →</a>
  </div>
  {_footer()}
</div></body></html>"""


def _html_livreur_assigne(client_nom: str, livreur_nom: str, livreur_tel: str,
                          client_tel: str, client_tel2: str, numero: str,
                          adresse: str, creneau: str, total: int,
                          pour_livreur: bool) -> str:
    """Email envoyé quand un livreur accepte une commande (2 versions)."""
    num_safe    = _s(numero)
    adr_safe    = _s(adresse)
    cren_safe   = _s(creneau).replace("_", " ")

    if pour_livreur:
        titre = "Mission acceptée"
        intro = (f"Vous avez accepté la livraison de la commande "
                 f"<strong>#{num_safe}</strong>. Rendez-vous au marché, "
                 f"puis confirmez chaque étape dans l'application.")
        rows = f"""
      <div class="info-row"><span class="info-label">N° Commande</span><span class="info-val">#{num_safe}</span></div>
      <div class="info-row"><span class="info-label">Client</span><span class="info-val">{_s(client_nom)}</span></div>
      <div class="info-row"><span class="info-label">Tél. client</span><span class="info-val">{_s(client_tel)}</span></div>
      {f'<div class="info-row"><span class="info-label">Tél. secours</span><span class="info-val">{_s(client_tel2)}</span></div>' if client_tel2 else ''}
      <div class="info-row"><span class="info-label">Adresse</span><span class="info-val">{adr_safe}</span></div>
      <div class="info-row"><span class="info-label">Créneau</span><span class="info-val">{cren_safe}</span></div>
      <div class="info-row" style="border:none"><span class="info-label">Montant</span><span class="info-val">{total:,} FCFA</span></div>"""
        action = "🛵 Bonne course ! Contactez le client uniquement pour la livraison."
    else:
        titre = "Livreur assigné à votre commande"
        intro = (f"Bonne nouvelle <strong>{_s(client_nom)}</strong> ! "
                 f"Votre livreur <strong>{_s(livreur_nom)}</strong> a accepté votre commande "
                 f"<strong>#{num_safe}</strong> et se rend au marché.")
        rows = f"""
      <div class="info-row"><span class="info-label">N° Commande</span><span class="info-val">#{num_safe}</span></div>
      <div class="info-row"><span class="info-label">Livreur</span><span class="info-val">{_s(livreur_nom)}</span></div>
      <div class="info-row"><span class="info-label">Tél. livreur</span><span class="info-val">{_s(livreur_tel)}</span></div>
      <div class="info-row" style="border:none"><span class="info-label">Créneau</span><span class="info-val">{cren_safe}</span></div>"""
        action = "Vous serez notifié(e) à chaque étape de la livraison."

    return f"""<!DOCTYPE html><html><head><meta charset="UTF-8">{_BASE_STYLE}</head>
<body><div class="wrap">
  {_header(titre)}
  <div class="body">
    <p style="font-size:15px;color:#374151">{intro}</p>
    <div style="background:#F9FAFB;border-radius:10px;padding:16px;margin:16px 0">{rows}
    </div>
    <p style="font-size:13px;color:#6B7280">{action}</p>
    <a href="{settings.FRONTEND_URL}/commandes" class="btn">Suivre la commande \u2192</a>
  </div>
  {_footer()}
</div></body></html>"""


# ── Envoi HTTP (synchrone) ────────────────────────────────────
def _send_email_brevo(to: str, subject: str, html_body: str) -> dict:
    """Envoi via Brevo API (HTTP, fonctionne sur Render free tier, tout destinataire)."""
    if not BREVO_API_KEY:
        return {"success": False, "error": "BREVO_API_KEY non configuré"}
    try:
        with httpx.Client(timeout=15) as client:
            resp = client.post(
                BREVO_URL,
                headers={
                    "api-key": BREVO_API_KEY,
                    "Content-Type": "application/json",
                    "Accept": "application/json",
                },
                json={
                    "sender": {"name": "ComeBuy", "email": BREVO_SENDER},
                    "to": [{"email": to}],
                    "subject": subject,
                    "htmlContent": html_body,
                },
            )
        if resp.status_code in (200, 201):
            print(f"[BREVO OK] -> {to} | {subject}")
            return {"success": True}
        print(f"[BREVO ERR] {resp.status_code} -> {resp.text[:300]}")
        return {"success": False, "error": f"HTTP {resp.status_code}: {resp.text[:200]}"}
    except Exception as e:
        print(f"[BREVO ERROR] -> {e}")
        return {"success": False, "error": str(e)}


def _send_email_resend(to: str, subject: str, html_body: str) -> dict:
    """Envoi via Resend API (fallback)."""
    if not RESEND_API_KEY:
        return {"success": False, "error": "RESEND_API_KEY non configuré"}
    try:
        with httpx.Client(timeout=15) as client:
            resp = client.post(
                RESEND_URL,
                headers={
                    "Authorization": f"Bearer {RESEND_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": "ComeBuy <onboarding@resend.dev>",
                    "to": [to],
                    "subject": subject,
                    "html": html_body,
                },
            )
        if resp.status_code in (200, 201):
            print(f"[RESEND OK] -> {to} | {subject}")
            return {"success": True}
        print(f"[RESEND ERR] {resp.status_code} -> {resp.text[:300]}")
        return {"success": False, "error": f"HTTP {resp.status_code}: {resp.text[:200]}"}
    except Exception as e:
        print(f"[RESEND ERROR] -> {e}")
        return {"success": False, "error": str(e)}


def _send_email_smtp(to: str, subject: str, html_body: str) -> dict:
    """Envoi direct via Gmail SMTP (fallback - bloqué sur Render free tier)."""
    if not GMAIL_PASSWORD:
        return {"success": False, "error": "GMAIL_APP_PASSWORD non configuré"}
    try:
        msg = MIMEMultipart("alternative")
        msg["Subject"] = subject
        msg["From"] = f"ComeBuy <{GMAIL_USER}>"
        msg["To"] = to
        msg.attach(MIMEText(html_body, "html", "utf-8"))

        with smtplib.SMTP("smtp.gmail.com", 587, timeout=15) as srv:
            srv.ehlo()
            srv.starttls()
            srv.login(GMAIL_USER, GMAIL_PASSWORD)
            srv.sendmail(GMAIL_USER, to, msg.as_string())

        print(f"[SMTP OK] -> {to} | {subject}")
        return {"success": True}
    except smtplib.SMTPAuthenticationError:
        print(f"[SMTP AUTH ERR] Vérifier GMAIL_USER / GMAIL_APP_PASSWORD")
        return {"success": False, "error": "Authentification Gmail échouée"}
    except Exception as e:
        print(f"[SMTP ERROR] -> {to} : {e}")
        return {"success": False, "error": str(e)}


def _send_email_codingmailer(to: str, subject: str, html_body: str) -> dict:
    """Fallback via CodingMailer HTTP."""
    try:
        with httpx.Client(timeout=10) as client:
            resp = client.post(
                MAILER_URL,
                json={"to": to, "subject": subject, "html": html_body,
                      "message": html_body, "body": html_body},
                headers={"Content-Type": "application/json"},
            )
        if resp.status_code in (200, 201, 204):
            print(f"[CODINGMAILER OK] -> {to}")
            return {"success": True}
        print(f"[CODINGMAILER ERR] {resp.status_code} -> {resp.text[:200]}")
        return {"success": False, "error": f"HTTP {resp.status_code}"}
    except Exception as e:
        print(f"[CODINGMAILER ERROR] -> {e}")
        return {"success": False, "error": str(e)}


def _send_email(to: str, subject: str, html_body: str) -> dict:
    """Envoie un email avec cascade : Brevo -> SMTP -> Resend -> CodingMailer."""
    if not is_valid_email(to):
        print(f"[EMAIL] Adresse invalide ignorée : {to!r}")
        return {"success": False, "error": "Adresse email invalide"}

    subject_clean = _s(subject, 150)

    # Simulation locale (EMAIL_SIMULATION=true dans le .env de dev uniquement) :
    # l'email est "envoyé" dans la console serveur — évite les timeouts de la cascade.
    # Ne s'applique que si aucun provider réel n'est configuré.
    if settings.EMAIL_SIMULATION and not (BREVO_API_KEY or GMAIL_PASSWORD or RESEND_API_KEY):
        print(f"[EMAIL SIMULATION] -> {to} | {subject_clean}")
        return {"success": True, "simulation": True}

    # 1) Brevo API (principal — tout destinataire, Render free OK)
    result = _send_email_brevo(to, subject_clean, html_body)
    if result["success"]:
        return result

    # 2) SMTP Gmail (fallback direct — contourne le blocage IP Brevo)
    print(f"[EMAIL] Brevo échoué ({result.get('error')}), essai SMTP Gmail...")
    result = _send_email_smtp(to, subject_clean, html_body)
    if result["success"]:
        return result

    # 3) Resend API (fallback — nécessite domaine vérifié pour envoi externe)
    print(f"[EMAIL] SMTP échoué ({result.get('error')}), essai Resend...")
    result = _send_email_resend(to, subject_clean, html_body)
    if result["success"]:
        return result

    # 4) CodingMailer (dernier recours)
    print(f"[EMAIL] Resend échoué ({result.get('error')}), essai CodingMailer...")
    return _send_email_codingmailer(to, subject_clean, html_body)


# ── API publique ──────────────────────────────────────────────
def send_otp_email(to_email: str, nom: str, otp: str,
                   contexte: str = "inscription") -> dict:
    """Envoie un OTP par email (inscription ou reset mot de passe)."""
    subject = (
        "ComeBuy — Votre code de vérification"
        if contexte != "reset"
        else "ComeBuy — Réinitialisation de mot de passe"
    )
    return _send_email(to_email, subject, _html_otp(otp, nom, contexte))


def send_welcome_email(to_email: str, nom: str, telephone: str,
                       role: str = "client", mot_de_passe: str = None) -> dict:
    """Envoie l'email de bienvenue après création de compte.
    Si mot_de_passe fourni (comptes créés par un admin), les identifiants sont inclus."""
    return _send_email(
        to_email,
        "ComeBuy — Bienvenue ! Votre compte est actif",
        _html_welcome(nom, telephone, role, mot_de_passe),
    )


def send_acceptation_emails(client_email: str, client_nom: str,
                            livreur_email: str, livreur_nom: str, livreur_tel: str,
                            client_tel: str, client_tel2: str, numero: str,
                            adresse: str, creneau: str, total: int) -> dict:
    """Envoie les 2 emails quand un livreur accepte une commande (client + livreur)."""
    results = {"client": {"success": False}, "livreur": {"success": False}}
    if client_email and is_valid_email(client_email):
        results["client"] = _send_email(
            client_email, f"ComeBuy — Livreur assigné à votre commande #{numero}",
            _html_livreur_assigne(client_nom, livreur_nom, livreur_tel,
                                  client_tel, client_tel2, numero,
                                  adresse, creneau, total, pour_livreur=False))
    if livreur_email and is_valid_email(livreur_email):
        results["livreur"] = _send_email(
            livreur_email, f"ComeBuy — Mission acceptée #{numero}",
            _html_livreur_assigne(client_nom, livreur_nom, livreur_tel,
                                  client_tel, client_tel2, numero,
                                  adresse, creneau, total, pour_livreur=True))
    return results


def send_invoice_email(to_email: str, nom: str, numero: str, lignes: list,
                       sous_total: int, frais_livraison: int, total: int,
                       adresse: str = "", creneau: str = "",
                       date_livraison: str = "", frais_courses: int = 0) -> dict:
    """Envoie la facture/confirmation de commande par email."""
    return _send_email(
        to_email,
        f"ComeBuy — Confirmation commande #{numero}",
        _html_invoice(nom, numero, lignes, sous_total, frais_livraison,
                      total, adresse, creneau, date_livraison, frais_courses),
    )
