"""
webhooks.py — Endpoints de confirmation paiement en temps réel
  POST /api/webhooks/notchpay  ← NotchPay notifie le serveur quand un paiement change de statut
  POST /api/webhooks/stripe    ← Stripe envoie les events (checkout.session.completed, etc.)
"""
import os, hmac, hashlib, json
from datetime import datetime
from fastapi import APIRouter, Request, HTTPException, Header
from sqlalchemy.orm import Session
from fastapi import Depends

from app.core.database import get_db
from app.models.models import Commande, Paiement, Notification

webhook_router = APIRouter(prefix="/webhooks", tags=["Webhooks paiement"])

NOTCHPAY_HASH = os.environ.get("NOTCHPAY_HASH", "")      # Secret hash NotchPay (dashboard)
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET", "")  # whsec_... Stripe


def _marquer_payee(cmd: Commande, pmt: Paiement | None, db: Session, mode: str) -> None:
    """Marque la commande comme payée et crée la notification."""
    if cmd.statut == "payee":
        return
    if pmt:
        pmt.statut = "confirme"
        pmt.confirme_at = datetime.utcnow()
    cmd.statut = "payee"
    cmd.payee_at = datetime.utcnow()
    db.add(Notification(
        destinataire_id=cmd.client_id,
        type="commande_confirmee",
        titre="Paiement confirmé ✅",
        corps=f"Commande {cmd.numero} payée via {mode}.",
        donnees_json={"commande_id": str(cmd.id)},
    ))
    db.commit()
    print(f"[WEBHOOK] Commande {cmd.numero} -> payee (via {mode})")


# ══════════════════════════════════════════════════════════
# NOTCHPAY WEBHOOK
# ══════════════════════════════════════════════════════════

@webhook_router.post("/notchpay")
async def notchpay_webhook(request: Request, db: Session = Depends(get_db)):
    """
    NotchPay envoie un POST dès que le statut d'une transaction change.
    Header X-Notch-Signature contient un HMAC-SHA256 du body avec le NOTCHPAY_HASH.
    """
    body = await request.body()
    raw = body.decode()

    # ── Vérification signature (si clé configurée) ──────────
    if NOTCHPAY_HASH:
        sig_header = request.headers.get("x-notch-signature", "")
        expected = hmac.new(
            NOTCHPAY_HASH.encode(), body, hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(expected, sig_header):
            print(f"[WEBHOOK NotchPay] Signature invalide")
            raise HTTPException(400, "Signature invalide")

    try:
        data = json.loads(raw)
    except Exception:
        raise HTTPException(400, "JSON invalide")

    event = data.get("event", "")
    tx = data.get("data", {}) or data.get("transaction", {})

    print(f"[WEBHOOK NotchPay] event={event} status={tx.get('status')} ref={tx.get('reference')}")

    status = (tx.get("status") or "").lower()
    reference = tx.get("reference") or tx.get("trxref")

    if status in ("complete", "completed", "success") and reference:
        # Chercher la commande par son numéro (= reference NotchPay)
        cmd = db.query(Commande).filter(Commande.numero == reference).first()
        if cmd:
            pmt = db.query(Paiement).filter(Paiement.commande_id == cmd.id).first()
            _marquer_payee(cmd, pmt, db, "Mobile Money")

    return {"received": True}


# ══════════════════════════════════════════════════════════
# STRIPE WEBHOOK
# ══════════════════════════════════════════════════════════

@webhook_router.post("/stripe")
async def stripe_webhook(
    request: Request,
    stripe_signature: str = Header(None, alias="stripe-signature"),
    db: Session = Depends(get_db),
):
    """
    Stripe envoie les events (checkout.session.completed, payment_intent.succeeded…).
    La signature est vérifiée avec le STRIPE_WEBHOOK_SECRET.
    """
    body = await request.body()

    # ── Vérification signature Stripe ──────────────────────
    if STRIPE_WEBHOOK_SECRET and stripe_signature:
        try:
            _verify_stripe_signature(body, stripe_signature, STRIPE_WEBHOOK_SECRET)
        except Exception as e:
            print(f"[WEBHOOK Stripe] Signature invalide: {e}")
            raise HTTPException(400, "Signature Stripe invalide")

    try:
        event = json.loads(body)
    except Exception:
        raise HTTPException(400, "JSON invalide")

    event_type = event.get("type", "")
    obj = event.get("data", {}).get("object", {})

    print(f"[WEBHOOK Stripe] type={event_type} id={obj.get('id')}")

    if event_type in ("checkout.session.completed", "payment_intent.succeeded"):
        session_id = obj.get("id")
        client_ref = obj.get("client_reference_id")  # = cmd.numero pour Checkout
        metadata = obj.get("metadata") or {}
        payment_status = obj.get("payment_status") or obj.get("status")

        if payment_status in ("paid", "succeeded"):
            cmd = None
            if client_ref:
                cmd = db.query(Commande).filter(Commande.numero == client_ref).first()
            if not cmd and metadata.get("commande_id"):
                cmd = db.query(Commande).filter(Commande.id == metadata["commande_id"]).first()
            if not cmd and metadata.get("reference"):
                cmd = db.query(Commande).filter(Commande.numero == metadata["reference"]).first()
            if cmd:
                pmt = db.query(Paiement).filter(Paiement.commande_id == cmd.id).first()
                if pmt and session_id:
                    pmt.reference_externe = session_id
                _marquer_payee(cmd, pmt, db, "Stripe")

    return {"received": True}


def _verify_stripe_signature(payload: bytes, sig_header: str, secret: str) -> None:
    """Vérifie la signature Stripe Webhook (algorithme officiel)."""
    parts = {k: v for k, v in (p.split("=", 1) for p in sig_header.split(",") if "=" in p)}
    timestamp = parts.get("t", "")
    v1 = parts.get("v1", "")
    signed = f"{timestamp}.".encode() + payload
    expected = hmac.new(secret.encode(), signed, hashlib.sha256).hexdigest()
    if not hmac.compare_digest(expected, v1):
        raise ValueError("Signature mismatch")


# ══════════════════════════════════════════════════════════
# SASPAY WEBHOOK
# ══════════════════════════════════════════════════════════

SASPAY_WEBHOOK_SECRET = os.environ.get("SASPAY_WEBHOOK_SECRET", "")


@webhook_router.post("/saspay")
async def saspay_webhook(request: Request, db: Session = Depends(get_db)):
    """
    SaasPay envoie un POST dès qu'un paiement change de statut (event transaction.*).
    Vérification conforme à la spec :
      - header X-Webhook-Signature : HMAC-SHA256 hex minuscules
      - header X-Webhook-Timestamp : secondes Unix, rejeté si écart > 300 s
      - message signé : f"{timestamp}.{corps brut}" avec le signing_secret
    """
    body = await request.body()

    # ── Vérification signature (si secret configuré) ────────
    if SASPAY_WEBHOOK_SECRET:
        sig_header = request.headers.get("x-webhook-signature", "")
        timestamp = request.headers.get("x-webhook-timestamp", "")
        # 1. Rejeter si le timestamp s'écarte de plus de 300 secondes
        try:
            ecart = abs(datetime.utcnow().timestamp() - int(timestamp))
        except (ValueError, TypeError):
            ecart = 9999
        if ecart > 300:
            raise HTTPException(401, "Webhook expiré (timestamp invalide)")
        # 2. Recalculer la signature sur f"{timestamp}.{corps brut}"
        signed = f"{timestamp}.".encode() + body
        expected = hmac.new(
            SASPAY_WEBHOOK_SECRET.encode(), signed, hashlib.sha256
        ).hexdigest()
        if not hmac.compare_digest(expected, sig_header.lower()):
            raise HTTPException(401, "Signature invalide")
    else:
        print("[SASPAY WEBHOOK] ⚠️ SASPAY_WEBHOOK_SECRET non configuré — signature non vérifiée")

    try:
        data = json.loads(body.decode())
    except Exception:
        raise HTTPException(400, "Payload JSON invalide")

    event = data.get("event") or data.get("type") or ""
    payload = data.get("data") or data
    payment_id = payload.get("id") or payload.get("payment_id") or ""
    status = (payload.get("status") or "").lower()
    metadata = payload.get("metadata") or {}
    ref_cmd = metadata.get("reference_commande") or payload.get("reference") or ""

    print(f"[SASPAY WEBHOOK] event={event} payment={payment_id} status={status} ref={ref_cmd}")

    if status not in ("success", "successful", "completed", "complete"):
        return {"received": True, "status": status}

    # Retrouver la commande via la référence externe du paiement ou le numéro
    pmt = None
    cmd = None
    if payment_id:
        pmt = db.query(Paiement).filter(Paiement.reference_externe == payment_id).first()
    if pmt:
        cmd = db.query(Commande).filter(Commande.id == pmt.commande_id).first()
    elif ref_cmd:
        cmd = db.query(Commande).filter(Commande.numero == ref_cmd).first()
        if cmd:
            pmt = db.query(Paiement).filter(Paiement.commande_id == cmd.id).first()

    if not cmd:
        print(f"[SASPAY WEBHOOK] Commande introuvable (payment={payment_id}, ref={ref_cmd})")
        return {"received": True, "error": "commande introuvable"}

    # Sécurité : revérifier le statut côté API avant de livrer
    from app.services.payment_service import verifier_paiement_saspay
    verif = await verifier_paiement_saspay(payment_id) if payment_id else {"success": False}
    if verif.get("success") and (verif.get("status") or "").lower() in ("success", "successful", "completed", "complete"):
        _marquer_payee(cmd, pmt, db, "SaasPay")
    else:
        print(f"[SASPAY WEBHOOK] Statut API non confirmé pour {payment_id}: {verif}")

    return {"received": True}
