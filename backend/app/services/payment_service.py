"""
Service de paiement multi-provider:
- NotchPay (MTN Mobile Money, Orange Money) — Cameroun
- Stripe (Visa, Mastercard, cartes internationales)
- PayPal (paiement international)

Docs:
  NotchPay: https://docs.notchpay.co
  Stripe:   https://docs.stripe.com/api
  PayPal:   https://developer.paypal.com/docs/api/orders/v2/
"""
import os
import socket
import httpx
from typing import Optional

from app.core.config import settings

# Charger .env (pydantic-settings ne pousse pas les variables dans os.environ)
try:
    from dotenv import load_dotenv
    load_dotenv()
except ImportError:
    pass

# ── Fallback DNS pour domaines paiements ────────────────
# Certains DNS ISP bloquent ou ne résolvent pas les APIs de paiement.
# On monkey-patch socket.getaddrinfo pour utiliser un DNS Google (8.8.8.8)
# en fallback quand le DNS OS échoue.
_FALLBACK_DNS_HOSTS = {
    "api.notchpay.co",
    "api.stripe.com",
    "checkout.stripe.com",
    "api-m.sandbox.paypal.com",
    "api-m.paypal.com",
    "demo.campay.net",
    "campay.net",
}
_original_getaddrinfo = socket.getaddrinfo
_dns_cache: dict = {}


def _resolve_via_google(hostname: str) -> Optional[str]:
    """Résout un hostname via le DoH (DNS over HTTPS) de Cloudflare en fallback."""
    if hostname in _dns_cache:
        return _dns_cache[hostname]
    try:
        import urllib.request, json
        url = f"https://1.1.1.1/dns-query?name={hostname}&type=A"
        req = urllib.request.Request(url, headers={"Accept": "application/dns-json"})
        with urllib.request.urlopen(req, timeout=5) as resp:
            data = json.loads(resp.read())
            for ans in data.get("Answer", []):
                if ans.get("type") == 1:
                    ip = ans["data"]
                    _dns_cache[hostname] = ip
                    print(f"[DNS fallback] {hostname} -> {ip} (via Cloudflare DoH)")
                    return ip
    except Exception as e:
        print(f"[DNS fallback error] {hostname}: {e}")
    return None


def _patched_getaddrinfo(host, port, *args, **kwargs):
    try:
        return _original_getaddrinfo(host, port, *args, **kwargs)
    except socket.gaierror:
        host_str = host.decode() if isinstance(host, bytes) else host
        if not isinstance(host_str, str):
            raise
        if (host_str in _FALLBACK_DNS_HOSTS
                or host_str.endswith(".notchpay.co")
                or host_str.endswith(".stripe.com")
                or host_str.endswith(".paypal.com")
                or host_str.endswith(".campay.net")):
            ip = _resolve_via_google(host_str)
            if ip:
                return _original_getaddrinfo(ip, port, *args, **kwargs)
        raise


socket.getaddrinfo = _patched_getaddrinfo

# ── NotchPay ────────────────────────────────────────────
NOTCHPAY_BASE = "https://api.notchpay.co"
NOTCHPAY_PUBLIC_KEY = os.environ.get("NOTCHPAY_PUBLIC_KEY", "")
NOTCHPAY_SANDBOX = os.environ.get("NOTCHPAY_SANDBOX", "true").lower() in ("true", "1", "yes")

# ── Stripe ──────────────────────────────────────────────
STRIPE_SECRET_KEY = os.environ.get("STRIPE_SECRET_KEY", "")
STRIPE_BASE = "https://api.stripe.com/v1"

# ── PayPal ──────────────────────────────────────────────
PAYPAL_CLIENT_ID = os.environ.get("PAYPAL_CLIENT_ID", "")
PAYPAL_SECRET = os.environ.get("PAYPAL_SECRET", "")
PAYPAL_SANDBOX = os.environ.get("PAYPAL_SANDBOX", "true").lower() in ("true", "1", "yes")
PAYPAL_BASE = "https://api-m.sandbox.paypal.com" if PAYPAL_SANDBOX else "https://api-m.paypal.com"

# ── Campay (MTN MoMo / Orange Money) ────────────────────
# Token permanent généré sur le dashboard Campay (dev.campay.net).
# CAMPAY_BASE_URL: https://demo.campay.net (test) ou https://campay.net (prod)
CAMPAY_TOKEN = os.environ.get("CAMPAY_TOKEN", "")
CAMPAY_BASE = os.environ.get("CAMPAY_BASE_URL", "https://demo.campay.net").rstrip("/")


# ══════════════════════════════════════════════════════════
# CAMPAY — MTN Mobile Money & Orange Money Cameroun
# ══════════════════════════════════════════════════════════

def _campay_headers():
    return {
        "Authorization": f"Token {CAMPAY_TOKEN}",
        "Content-Type": "application/json",
    }


def _campay_phone(telephone: str) -> str:
    """Normalise le numéro au format Campay : 237XXXXXXXXX (sans +)."""
    digits = "".join(c for c in telephone if c.isdigit())
    if digits.startswith("237"):
        return digits
    if digits.startswith("6"):
        return "237" + digits
    return digits


def campay_actif() -> bool:
    return bool(CAMPAY_TOKEN)


async def initier_paiement_campay(
    montant_fcfa: int,
    telephone: str,
    reference: str,
    description: str = "Commande ComeBuy",
) -> dict:
    """Déclenche un push USSD MTN/Orange via Campay POST /api/collect/.
    Le client reçoit une demande de paiement sur son téléphone (code PIN)."""
    if not CAMPAY_TOKEN:
        print(f"[CAMPAY SIMULATION] {reference} -> {montant_fcfa} FCFA pour {telephone}")
        return {
            "success": True,
            "simulation": True,
            "reference": reference,
            "transaction_ref": reference,
            "message": "Paiement simulé (pas de token Campay configuré)",
        }

    tel = _campay_phone(telephone)
    payload = {
        "amount": str(int(montant_fcfa)),
        "currency": "XAF",
        "from": tel,
        "description": description[:100],
        "external_reference": reference,
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{CAMPAY_BASE}/api/collect/",
                json=payload,
                headers=_campay_headers(),
            )
            try:
                data = resp.json()
            except Exception:
                data = {}
            print(f"[CAMPAY COLLECT] ref={reference} tel={tel} -> HTTP {resp.status_code}: {data}")

            if resp.status_code in (200, 201, 202):
                ref = data.get("reference") or reference
                return {
                    "success": True,
                    "transaction_ref": ref,
                    "status": (data.get("status") or "PENDING").lower(),
                    "operator": data.get("operator"),
                    "ussd_code": data.get("ussd_code"),
                    "message": (
                        f"Demande de paiement envoyée au {tel}. "
                        f"Confirmez avec votre code PIN "
                        f"({'*126#' if 'mtn' in (data.get('operator') or '').lower() else '#150*50#'})."
                    ),
                }
            return {
                "success": False,
                "error": data.get("message") or data.get("detail") or f"Erreur Campay (HTTP {resp.status_code})",
                "details": data,
            }
    except Exception as e:
        print(f"[CAMPAY ERROR] {e}")
        return {"success": False, "error": str(e)}


async def verifier_paiement_campay(reference: str) -> dict:
    """Poll le statut d'une transaction Campay. Statuts: PENDING / SUCCESSFUL / FAILED."""
    if not CAMPAY_TOKEN:
        return {"success": True, "simulation": True, "status": "successful"}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"{CAMPAY_BASE}/api/transaction/{reference}/",
                headers=_campay_headers(),
            )
            data = resp.json()
            if resp.status_code == 200:
                return {
                    "success": True,
                    "status": (data.get("status") or "").lower(),
                    "amount": data.get("amount"),
                    "currency": data.get("currency"),
                    "operator": data.get("operator"),
                    "reference": data.get("reference"),
                }
            return {"success": False, "error": data.get("detail", "Transaction introuvable")}
    except Exception as e:
        return {"success": False, "error": str(e)}


def get_headers():
    return {
        "Authorization": NOTCHPAY_PUBLIC_KEY,
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


def _detect_momo_channel(telephone: str) -> str:
    """Détecte l'opérateur (MTN ou Orange) à partir du numéro camerounais.
    MTN CM : 67x, 650-654, 680-684
    Orange CM : 69x, 655-659, 685-689, 656-659
    """
    digits = telephone.lstrip("+").replace(" ", "")
    if digits.startswith("237"):
        digits = digits[3:]
    if not digits or len(digits) < 9:
        return "cm.mtn"  # défaut
    prefix3 = digits[:3]
    prefix2 = digits[:2]
    # MTN
    if prefix2 == "67" or prefix3 in ("650","651","652","653","654","680","681","682","683","684"):
        return "cm.mtn"
    # Orange
    if prefix2 == "69" or prefix3 in ("655","656","657","658","659","685","686","687","688","689"):
        return "cm.orange"
    return "cm.mtn"


async def initier_paiement(
    montant_fcfa: int,
    telephone: str,
    email: Optional[str],
    reference: str,
    description: str = "Commande Marché·CM",
    callback_url: str = "",
    operator: Optional[str] = None,  # "mtn" ou "orange" ; auto-détecté si None
) -> dict:
    """
    Initie un paiement Mobile Money (MTN/Orange CM) via NotchPay en flux DIRECT :
    1. /payments/initialize -> crée la transaction, récupère la référence
    2. /payments/{ref} (POST) avec channel cm.mtn/cm.orange + phone -> déclenche le push USSD
       -> le client reçoit une notification sur son téléphone et confirme avec son code PIN.

    Le client NE QUITTE PAS l'application, contrairement au flux hosted.
    """
    if not NOTCHPAY_PUBLIC_KEY:
        print(f"[PAIEMENT SIMULATION] {reference} -> {montant_fcfa} FCFA pour {telephone}")
        return {
            "success": True,
            "simulation": True,
            "reference": reference,
            "message": "Paiement simulé (pas de clé NotchPay configurée)",
        }

    # Normaliser le téléphone au format E.164 (+237XXXXXXXXX)
    tel_clean = telephone.replace(" ", "").replace("-", "")
    if not tel_clean.startswith("+"):
        if tel_clean.startswith("237"):
            tel_clean = "+" + tel_clean
        elif tel_clean.startswith("6"):
            tel_clean = "+237" + tel_clean
        else:
            tel_clean = "+" + tel_clean

    # Détection automatique de l'opérateur si non précisé
    if operator == "mtn":
        channel = "cm.mtn"
    elif operator == "orange":
        channel = "cm.orange"
    else:
        channel = _detect_momo_channel(tel_clean)

    init_payload = {
        "email": email or f"{tel_clean.lstrip('+')}@{settings.FRONTEND_URL.replace('https://', '').replace('http://', '')}",
        "amount": int(montant_fcfa),
        "currency": "XAF",
        "phone": tel_clean,
        "reference": reference,
        "description": description,
        "callback": callback_url,
    }

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            # ──── Étape 1 : Initialize ────────────────────────────────
            print(f"[NOTCHPAY INIT] ref={reference} tel={tel_clean} channel={channel} montant={montant_fcfa}")
            init_resp = await client.post(
                f"{NOTCHPAY_BASE}/payments/initialize",
                json=init_payload,
                headers=get_headers(),
            )
            try:
                init_data = init_resp.json()
            except Exception:
                init_data = {}
            print(f"[NOTCHPAY INIT RESP] status={init_resp.status_code} body={init_data}")

            if init_resp.status_code not in (200, 201):
                return {
                    "success": False,
                    "error": init_data.get("message", f"Erreur NotchPay initialisation (HTTP {init_resp.status_code})"),
                    "details": init_data,
                }

            tx_ref = (init_data.get("transaction") or {}).get("reference") or reference
            authorization_url = init_data.get("authorization_url") or ""

            # ──── Étape 2 : Direct charge -> push USSD ─────────────────
            # Orange Money CM : le push USSD n'est pas toujours activé.
            # Si l'échec est détecté -> on bascule automatiquement sur la
            # page hébergée NotchPay (le client paye dans son navigateur).
            charge_payload = {
                "channel": channel,
                "data": {"phone": tel_clean},
            }
            charge_resp = await client.post(
                f"{NOTCHPAY_BASE}/payments/{tx_ref}",
                json=charge_payload,
                headers=get_headers(),
            )
            try:
                charge_data = charge_resp.json()
            except Exception:
                charge_data = {}
            print(f"[NOTCHPAY CHARGE {channel}] {tx_ref} -> HTTP {charge_resp.status_code}: {charge_data}")

            charge_status = (
                charge_data.get("status")
                or (charge_data.get("transaction") or {}).get("status")
                or ""
            ).lower()

            # Détecter si on est en mode sandbox (clé test)
            is_sandbox = init_data.get("transaction", {}).get("sandbox", False)
            if is_sandbox:
                print(f"[NOTCHPAY SANDBOX] Compte en mode TEST — les vraies notifications ne seront pas envoyées.")

            if charge_resp.status_code in (200, 201, 202) and charge_status not in ("failed", "canceled", "cancelled"):
                # Le push USSD a bien été déclenché
                return {
                    "success": True,
                    "sandbox": is_sandbox,
                    "transaction_ref": tx_ref,
                    "channel": channel,
                    "operator": "MTN" if channel == "cm.mtn" else "Orange",
                    "status": charge_status or "pending",
                    "checkout_url": authorization_url,   # toujours inclus comme secours
                    "message": (
                        f"Notification envoyée au {tel_clean}. "
                        f"Composez {'#150*50#' if channel == 'cm.orange' else '*126#'} "
                        f"si vous ne recevez rien, puis entrez votre code PIN."
                    ),
                }
            else:
                # ── Push USSD échoué -> basculement sur page hébergée ──
                err_msg = charge_data.get("message") or charge_data.get("error") or "Push USSD indisponible"
                # Cas spécial : compte sandbox avec vrai numéro -> message lisible
                if "Invalid test phone number" in err_msg or is_sandbox:
                    err_msg = (
                        "Votre compte NotchPay est en mode TEST (sandbox). "
                        "Les notifications ne sont pas envoyées sur de vrais numéros. "
                        "Utilisez la page de paiement ci-dessous pour finaliser."
                    )
                print(f"[NOTCHPAY FALLBACK HOSTED] {channel} charge échouée, on utilise {authorization_url}")
                return {
                    "success": True,
                    "sandbox": is_sandbox,
                    "transaction_ref": tx_ref,
                    "channel": channel,
                    "operator": "MTN" if channel == "cm.mtn" else "Orange",
                    "fallback_to_hosted": True,
                    "checkout_url": authorization_url,
                    "message": err_msg,
                }
    except Exception as e:
        print(f"[NOTCHPAY ERROR] {e}")
        return {"success": False, "error": str(e)}


async def verifier_paiement(reference: str) -> dict:
    """Vérifie le statut d'un paiement NotchPay."""
    if not NOTCHPAY_PUBLIC_KEY:
        return {"success": True, "simulation": True, "status": "complete"}

    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"{NOTCHPAY_BASE}/payments/{reference}",
                headers=get_headers(),
            )
            data = resp.json()
            tx = data.get("transaction", {})
            return {
                "success": True,
                "status": tx.get("status"),
                "amount": tx.get("amount"),
                "currency": tx.get("currency"),
                "reference": tx.get("reference"),
            }
    except Exception as e:
        return {"success": False, "error": str(e)}


# ══════════════════════════════════════════════════════════
# STRIPE — Cartes bancaires internationales
# ══════════════════════════════════════════════════════════

async def initier_paiement_stripe(
    montant_fcfa: int,
    email: Optional[str],
    reference: str,
    description: str = "Commande Marché·CM",
    success_url: str = "",
    cancel_url: str = "",
    commande_id: str = "",
) -> dict:
    """Crée une session Stripe Checkout (redirige l'utilisateur vers Stripe)."""
    if not STRIPE_SECRET_KEY:
        print(f"[STRIPE SIMULATION] {reference} -> {montant_fcfa} FCFA")
        return {
            "success": True,
            "simulation": True,
            "reference": reference,
            "checkout_url": f"/paiement/simulation?ref={reference}&mode=stripe",
            "message": "Paiement Stripe simulé (pas de clé configurée)",
        }

    import base64
    auth_header = base64.b64encode(f"{STRIPE_SECRET_KEY}:".encode()).decode()

    meta_id = commande_id or reference
    payload = {
        "payment_method_types[]": "card",
        "line_items[0][price_data][currency]": "xaf",
        "line_items[0][price_data][product_data][name]": description,
        "line_items[0][price_data][unit_amount]": str(montant_fcfa),
        "line_items[0][quantity]": "1",
        "mode": "payment",
        "client_reference_id": reference,
        "customer_email": email or "",
        "phone_number_collection[enabled]": "true",
        "metadata[commande_id]": meta_id,
        "metadata[reference]": reference,
        "payment_intent_data[metadata][commande_id]": meta_id,
        "payment_intent_data[metadata][reference]": reference,
        "success_url": success_url or f"{settings.FRONTEND_URL}/commande/succes?ref={{CHECKOUT_SESSION_ID}}",
        "cancel_url": cancel_url or f"{settings.FRONTEND_URL}/panier",
    }

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{STRIPE_BASE}/checkout/sessions",
                data=payload,
                headers={
                    "Authorization": f"Basic {auth_header}",
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Idempotency-Key": f"checkout-{meta_id}",
                },
            )
            data = resp.json()
            if resp.status_code in (200, 201):
                return {
                    "success": True,
                    "checkout_url": data.get("url"),
                    "session_id": data.get("id"),
                    "reference": reference,
                }
            else:
                return {"success": False, "error": data.get("error", {}).get("message", "Erreur Stripe")}
    except Exception as e:
        print(f"[STRIPE ERROR] {e}")
        return {"success": False, "error": str(e)}


# ══════════════════════════════════════════════════════════
# PAYPAL — Paiement international
# ══════════════════════════════════════════════════════════

async def _get_paypal_token() -> Optional[str]:
    """Obtient un access token PayPal via client credentials."""
    if not PAYPAL_CLIENT_ID or not PAYPAL_SECRET:
        return None
    try:
        import base64
        credentials = base64.b64encode(f"{PAYPAL_CLIENT_ID}:{PAYPAL_SECRET}".encode()).decode()
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.post(
                f"{PAYPAL_BASE}/v1/oauth2/token",
                data="grant_type=client_credentials",
                headers={
                    "Authorization": f"Basic {credentials}",
                    "Content-Type": "application/x-www-form-urlencoded",
                },
            )
            if resp.status_code == 200:
                return resp.json().get("access_token")
    except Exception as e:
        print(f"[PAYPAL TOKEN ERROR] {e}")
    return None


async def initier_paiement_paypal(
    montant_fcfa: int,
    email: Optional[str],
    reference: str,
    description: str = "Commande Marché·CM",
    return_url: str = "",
    cancel_url: str = "",
    commande_id: str = "",
) -> dict:
    """Crée une commande PayPal (redirige l'utilisateur vers PayPal)."""
    if not PAYPAL_CLIENT_ID or not PAYPAL_SECRET:
        print(f"[PAYPAL SIMULATION] {reference} -> {montant_fcfa} FCFA")
        return {
            "success": True,
            "simulation": True,
            "reference": reference,
            "checkout_url": f"/paiement/simulation?ref={reference}&mode=paypal",
            "message": "Paiement PayPal simulé (pas de clé configurée)",
        }

    token = await _get_paypal_token()
    if not token:
        return {"success": False, "error": "Impossible d'obtenir un token PayPal"}

    # Convertir FCFA en EUR pour PayPal (taux approximatif 1 EUR ≈ 656 XAF)
    montant_eur = round(montant_fcfa / 656, 2)

    payload = {
        "intent": "CAPTURE",
        "purchase_units": [{
            "reference_id": reference,
            "custom_id": commande_id or reference,
            "description": description,
            "amount": {
                "currency_code": "EUR",
                "value": str(montant_eur),
            },
        }],
        "application_context": {
            "return_url": return_url or f"{settings.FRONTEND_URL}/commande/succes",
            "cancel_url": cancel_url or f"{settings.FRONTEND_URL}/panier",
            "brand_name": "ComeBuy Marché",
            "user_action": "PAY_NOW",
        },
    }

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{PAYPAL_BASE}/v2/checkout/orders",
                json=payload,
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                    "PayPal-Request-Id": f"order-{commande_id or reference}",
                },
            )
            data = resp.json()
            if resp.status_code in (200, 201):
                approve_link = next(
                    (l["href"] for l in data.get("links", []) if l.get("rel") == "approve"), None
                )
                return {
                    "success": True,
                    "order_id": data.get("id"),
                    "checkout_url": approve_link,
                    "reference": reference,
                }
            else:
                return {"success": False, "error": str(data)}
    except Exception as e:
        print(f"[PAYPAL ERROR] {e}")
        return {"success": False, "error": str(e)}


async def creer_payment_intent_stripe(
    montant_fcfa: int,
    email: Optional[str],
    reference: str,
    commande_id: str = "",
) -> dict:
    """Crée un PaymentIntent pour le formulaire carte intégré (sans redirection)."""
    if not STRIPE_SECRET_KEY:
        print(f"[STRIPE SIMULATION] intent {reference} -> {montant_fcfa} FCFA")
        return {
            "success": True,
            "simulation": True,
            "client_secret": "pi_simulation_secret",
            "payment_intent_id": "pi_simulation",
            "reference": reference,
        }
    import base64
    auth_header = base64.b64encode(f"{STRIPE_SECRET_KEY}:".encode()).decode()
    meta_id = commande_id or reference
    payload = {
        "amount": str(montant_fcfa),
        "currency": "xaf",
        "automatic_payment_methods[enabled]": "true",
        "receipt_email": email or "",
        "metadata[commande_id]": meta_id,
        "metadata[reference]": reference,
        "description": f"Commande {reference} — ComeBuy",
    }
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{STRIPE_BASE}/payment_intents",
                data=payload,
                headers={
                    "Authorization": f"Basic {auth_header}",
                    "Content-Type": "application/x-www-form-urlencoded",
                    "Idempotency-Key": f"intent-{meta_id}",
                },
            )
            data = resp.json()
            if resp.status_code in (200, 201):
                return {
                    "success": True,
                    "client_secret": data.get("client_secret"),
                    "payment_intent_id": data.get("id"),
                    "reference": reference,
                }
            return {"success": False, "error": data.get("error", {}).get("message", "Erreur Stripe")}
    except Exception as e:
        print(f"[STRIPE INTENT ERROR] {e}")
        return {"success": False, "error": str(e)}


async def verifier_payment_intent(intent_id: str) -> dict:
    """Vérifie le statut d'un PaymentIntent (paiement intégré)."""
    if not STRIPE_SECRET_KEY:
        return {"success": True, "simulation": True, "status": "succeeded"}
    import base64
    auth_header = base64.b64encode(f"{STRIPE_SECRET_KEY}:".encode()).decode()
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                f"{STRIPE_BASE}/payment_intents/{intent_id}",
                headers={"Authorization": f"Basic {auth_header}"},
            )
            data = resp.json()
            if resp.status_code == 200:
                return {
                    "success": True,
                    "status": data.get("status"),  # succeeded / requires_payment_method / processing
                    "amount": data.get("amount"),
                    "currency": data.get("currency"),
                    "intent_id": intent_id,
                }
            return {"success": False, "error": data.get("error", {}).get("message")}
    except Exception as e:
        return {"success": False, "error": str(e)}


async def verifier_paiement_stripe(session_id: str) -> dict:
    """Vérifie le statut réel d'une session Stripe Checkout."""
    if not STRIPE_SECRET_KEY:
        return {"success": True, "simulation": True, "status": "paid"}
    import base64
    auth_header = base64.b64encode(f"{STRIPE_SECRET_KEY}:".encode()).decode()
    try:
        async with httpx.AsyncClient(timeout=20) as client:
            resp = await client.get(
                f"{STRIPE_BASE}/checkout/sessions/{session_id}",
                headers={"Authorization": f"Basic {auth_header}"},
            )
            data = resp.json()
            if resp.status_code == 200:
                return {
                    "success": True,
                    "status": data.get("payment_status"),  # "paid" / "unpaid"
                    "amount_total": data.get("amount_total"),
                    "currency": data.get("currency"),
                    "customer_email": data.get("customer_details", {}).get("email"),
                    "session_id": session_id,
                }
            return {"success": False, "error": data.get("error", {}).get("message")}
    except Exception as e:
        return {"success": False, "error": str(e)}


async def capturer_paiement_paypal(order_id: str) -> dict:
    """Capture (finalise) une commande PayPal approuvée par le client."""
    if not PAYPAL_CLIENT_ID or not PAYPAL_SECRET:
        return {"success": True, "simulation": True, "status": "COMPLETED"}
    token = await _get_paypal_token()
    if not token:
        return {"success": False, "error": "Token PayPal indisponible"}
    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{PAYPAL_BASE}/v2/checkout/orders/{order_id}/capture",
                headers={
                    "Authorization": f"Bearer {token}",
                    "Content-Type": "application/json",
                },
            )
            data = resp.json()
            if resp.status_code in (200, 201):
                return {
                    "success": True,
                    "status": data.get("status"),  # COMPLETED
                    "order_id": order_id,
                    "payer_email": data.get("payer", {}).get("email_address"),
                }
            return {"success": False, "error": str(data)}
    except Exception as e:
        return {"success": False, "error": str(e)}

# ══════════════════════════════════════════════════════════
# SASPAY — Mobile Money & cartes (multi-pays africains)
# ══════════════════════════════════════════════════════════

SASPAY_API_KEY = os.environ.get("SASPAY_API_KEY", "")
SASPAY_BASE = "https://api.saspay.me/api/v1"


def saspay_actif() -> bool:
    return bool(SASPAY_API_KEY)


def _saspay_headers(idempotency_key: Optional[str] = None):
    headers = {
        "Authorization": f"Bearer {SASPAY_API_KEY}",
        "Content-Type": "application/json",
    }
    if idempotency_key:
        headers["Idempotency-Key"] = idempotency_key
    return headers


def _detect_network_saspay(telephone: str, operator: Optional[str] = None) -> str:
    """Détecte le réseau SaasPay pour le Cameroun.
    MTN CM : 67x, 650-654, 680-684 ; Orange CM : 69x, 655-659, 685-689."""
    if operator == "mtn":
        return "mtn_cm"
    if operator == "orange":
        return "orange_cm"
    digits = telephone.lstrip("+").replace(" ", "")
    if digits.startswith("237"):
        digits = digits[3:]
    if len(digits) < 2:
        return "mtn_cm"
    prefix2 = digits[:2]
    prefix3 = digits[:3]
    if prefix2 == "67" or prefix3 in ("650", "651", "652", "653", "654",
                                       "680", "681", "682", "683", "684"):
        return "mtn_cm"
    if prefix2 == "69" or prefix3 in ("655", "656", "657", "658", "659",
                                       "685", "686", "687", "688", "689"):
        return "orange_cm"
    return "mtn_cm"


def _saspay_phone(telephone: str) -> str:
    """Normalise au format E.164 (+237XXXXXXXXX)."""
    digits = "".join(c for c in telephone if c.isdigit())
    if digits.startswith("237"):
        return "+" + digits
    if digits.startswith("6"):
        return "+237" + digits
    return "+" + digits


async def initier_paiement_saspay(
    montant_fcfa: int,
    telephone: str,
    reference: str,
    description: str = "Commande ComeBuy",
    email: Optional[str] = None,
    nom_complet: Optional[str] = None,
    operator: Optional[str] = None,
) -> dict:
    """Déclenche un push USSD via SaasPay POST /payments/softpay/.
    Le client reçoit une demande de paiement sur son téléphone et confirme
    avec son code PIN. Si checkout_url est retourné (certains réseaux),
    il faut rediriger le client vers cette page."""
    if not SASPAY_API_KEY:
        print(f"[SASPAY SIMULATION] {reference} -> {montant_fcfa} FCFA pour {telephone}")
        return {
            "success": True,
            "simulation": True,
            "reference": reference,
            "transaction_ref": reference,
            "message": "Paiement simulé (pas de clé SaasPay configurée)",
        }

    tel = _saspay_phone(telephone)
    network = _detect_network_saspay(tel, operator)

    prenom, nom = "", ""
    if nom_complet:
        parties = nom_complet.strip().split()
        prenom = parties[0] if parties else ""
        nom = " ".join(parties[1:]) if len(parties) > 1 else prenom

    payload = {
        "amount": f"{montant_fcfa}.00",
        "currency": "XAF",
        "country": "CM",
        "network": network,
        "description": description,
        "customer": {
            "email": email or f"client-{reference}@comebuy.cm",
            "first_name": prenom or "Client",
            "last_name": nom or "ComeBuy",
            "phone": tel,
        },
        "metadata": {"reference_commande": reference},
    }

    idem_key = f"pay-{reference}"

    try:
        async with httpx.AsyncClient(timeout=30) as client:
            resp = await client.post(
                f"{SASPAY_BASE}/payments/softpay/",
                json=payload,
                headers=_saspay_headers(idem_key),
            )
            try:
                data = resp.json()
            except Exception:
                data = {}
            print(f"[SASPAY SOFTPAY] ref={reference} tel={tel} network={network} -> HTTP {resp.status_code}: {data}")

            body = data.get("data") or data
            payment_id = body.get("id") or body.get("payment_id") or reference
            checkout_url = body.get("checkout_url") or ""

            if resp.status_code in (200, 201, 202) and data.get("success", True):
                return {
                    "success": True,
                    "transaction_ref": payment_id,
                    "status": (body.get("status") or "PENDING").lower(),
                    "network": network,
                    "checkout_url": checkout_url,
                    "message": (
                        "Redirection vers la page de paiement SaasPay."
                        if checkout_url else
                        f"Demande de paiement envoyée au {tel}. Confirmez avec votre code PIN."
                    ),
                }
            # Format erreurs SaaSPay : {"error": {"champ": ["msg1", ...]}, "code": 400}
            err = None
            err_data = data.get("error")
            if isinstance(err_data, dict):
                msgs = []
                for champ, liste in err_data.items():
                    if isinstance(liste, list):
                        msgs.extend(str(m) for m in liste)
                    elif isinstance(liste, str):
                        msgs.append(liste)
                err = " ".join(msgs) or err_data.get("message")
            return {
                "success": False,
                "error": err or data.get("message") or f"Erreur SaasPay (HTTP {resp.status_code})",
                "details": data,
            }
    except Exception as e:
        print(f"[SASPAY ERROR] {e}")
        return {"success": False, "error": str(e)}


async def verifier_paiement_saspay(payment_id: str) -> dict:
    """Vérifie le statut d'un paiement SaasPay. Seul SUCCESS autorise la livraison."""
    if not SASPAY_API_KEY:
        return {"success": True, "simulation": True, "status": "success"}
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            resp = await client.get(
                f"{SASPAY_BASE}/payments/{payment_id}/verify/",
                headers=_saspay_headers(),
            )
            try:
                data = resp.json()
            except Exception:
                data = {}
            body = data.get("data") or data
            if resp.status_code == 200:
                return {
                    "success": True,
                    "status": (body.get("status") or "").lower(),
                    "net_amount": body.get("net_amount"),
                    "currency": body.get("currency"),
                }
            return {"success": False, "error": data.get("detail", "Paiement introuvable")}
    except Exception as e:
        return {"success": False, "error": str(e)}
