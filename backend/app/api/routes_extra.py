"""
routes_extra.py — Suggestions, gestion prix, zones de livraison par distance
"""
import math
import os
import uuid
from datetime import datetime, timedelta
from typing import Optional, List
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile, File
from fastapi.responses import Response
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, or_
from uuid import UUID

from app.core.database import get_db
from app.core.security import get_current_user, get_current_admin, get_current_staff, get_optional_user
from app.models.models import (
    Section, Produit, Adresse, ZoneLivraison, Commande,
    SuggestionProduit, VoteSuggestion, HistoriquePrix,
    FideliteCompte, FideliteTransaction, Notification, Utilisateur,
    Ingredient, PanierItem, Parametre
)

# ──────────────────────────────────────────────
# UTILITAIRE : calcul distance haversine (km)
# ──────────────────────────────────────────────
MARCHE_LAT  = 3.8667   # Marché Mokolo, Yaoundé
MARCHE_LON  = 11.5167

def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    R = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat/2)**2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon/2)**2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

def heure_cameroun() -> datetime:
    """Heure locale Cameroun (WAT = UTC+1, pas d'heure d'été)."""
    return datetime.utcnow() + timedelta(hours=1)

def est_heure_pointe(now: datetime) -> bool:
    """Majoration aux heures de pointe, 7j/7 : 11h–14h et 18h–22h."""
    return now.hour in range(11, 14) or now.hour in range(18, 22)

def _get_zone(distance_km: float, db: Session):
    zones = db.query(ZoneLivraison).filter(ZoneLivraison.actif == True).order_by(ZoneLivraison.distance_min_km).all()
    for z in zones:
        dmax = float(z.distance_max_km) if z.distance_max_km else 9999
        if float(z.distance_min_km) <= distance_km <= dmax:
            return z, zones
    return (zones[-1] if zones else None), zones

def detail_frais(distance_km: float, pointe: bool, db: Session, poids_kg: float = 0.0) -> dict:
    """
    Formule combinée :
        frais = frais_base + (distance_km × prix_par_km) + (poids_kg × prix_par_kg)
        si heure de pointe (Lun-Ven) : frais × (1 + majoration_pct/100)
    Cette formule intègre distance ET poids ensemble — les grandes distances
    ne deviennent pas exorbitantes car le tarif/km reste faible.
    """
    zone, _ = _get_zone(distance_km, db)
    if zone is None:
        return {"frais_total": 1000, "frais_base": 1000, "part_distance": 0,
                "part_poids": 0, "majoration": 0, "zone_nom": None,
                "delai_min": 60, "delai_max": 90, "est_pointe": pointe}

    frais_base  = int(getattr(zone, 'frais_base_fcfa', None) or zone.frais_fcfa or 200)
    prix_km     = float(getattr(zone, 'prix_par_km_fcfa', None) or 50)
    prix_kg     = float(getattr(zone, 'prix_par_kg_fcfa', None) or 0)
    maj_pct     = int(getattr(zone, 'majoration_pointe_pct', None) or 20)

    part_distance = round(distance_km * prix_km)
    part_poids    = round(poids_kg * prix_kg) if poids_kg > 0 else 0
    sous_total    = frais_base + part_distance + part_poids

    majoration = round(sous_total * maj_pct / 100) if pointe else 0
    frais_total = max(1000, sous_total + majoration)  # minimum 1000 FCFA, livraison jamais gratuite

    return {
        "frais_total":     frais_total,
        "frais_base":      frais_base,
        "prix_par_km":     prix_km,
        "prix_par_kg":     prix_kg,
        "part_distance":   part_distance,
        "part_poids":      part_poids,
        "majoration":      majoration,
        "majoration_pct":  maj_pct if pointe else 0,
        "est_pointe":      pointe,
        "zone_nom":        zone.nom,
        "zone_couleur":    zone.couleur_hex,
        "delai_min":       zone.delai_min,
        "delai_max":       zone.delai_max,
        "distance_km":     round(distance_km, 2),
        "poids_kg":        poids_kg,
    }

def calculer_frais_livraison(distance_km: float, pointe: bool, db: Session, poids_kg: float = 0.0) -> int:
    return detail_frais(distance_km, pointe, db, poids_kg)["frais_total"]

# ── FRAIS DE COURSES (paramétrables, revenu ComeBuy) ───────────
def param_int(db: Session, cle: str, defaut: int) -> int:
    p = db.query(Parametre).filter(Parametre.cle == cle).first()
    try: return int(p.valeur) if p else defaut
    except (TypeError, ValueError): return defaut

def frais_courses_pour(db: Session, client_id) -> tuple:
    """(montant_du, courses_gratuites_restantes).
    Les N premières commandes non annulées du client sont sans frais de
    courses ; ensuite le montant configuré s'applique à chaque commande."""
    montant = param_int(db, "frais_courses_fcfa", 500)
    nb_gratuites = param_int(db, "courses_gratuites_nb", 3)
    if client_id is None:
        return montant, nb_gratuites
    n = (db.query(Commande)
         .filter(Commande.client_id == client_id, Commande.statut != "annulee").count())
    restantes = max(0, nb_gratuites - n)
    return (0 if restantes > 0 else montant), restantes

def get_zone_pour_distance(distance_km: float, db: Session):
    z, _ = _get_zone(distance_km, db)
    return z

def point_depart(db: Session, dest_lat: float = None, dest_lon: float = None):
    """Point d'achat actif le plus proche de la destination (repli : Marché Mokolo).
    Retourne (lat, lon, point_achat_ou_None)."""
    from app.models.models import PointAchat
    pas = [p for p in db.query(PointAchat).filter(PointAchat.actif == True).all()
           if p.latitude is not None and p.longitude is not None]
    if dest_lat is not None and dest_lon is not None and pas:
        pa = min(pas, key=lambda p: haversine(dest_lat, dest_lon, float(p.latitude), float(p.longitude)))
        return float(pa.latitude), float(pa.longitude), pa
    if pas:
        return float(pas[0].latitude), float(pas[0].longitude), pas[0]
    return MARCHE_LAT, MARCHE_LON, None

# ══════════════════════════════════════════════
# ZONES DE LIVRAISON (public)
# ══════════════════════════════════════════════
zones_router = APIRouter(prefix="/zones-livraison", tags=["Zones livraison"])

@zones_router.get("/")
def get_zones(db: Session = Depends(get_db)):
    return db.query(ZoneLivraison).filter(ZoneLivraison.actif == True).order_by(ZoneLivraison.ordre).all()

def geocoder_adresse(adr, db):
    """Remplit latitude/longitude de l'adresse via Nominatim (OpenStreetMap).
    Best-effort : silencieux si le service est indisponible. Persiste pour
    ne géocoder qu'une seule fois par adresse."""
    if adr.latitude is not None and adr.longitude is not None:
        return
    try:
        import urllib.request, urllib.parse, json as _json
        q = urllib.parse.quote(f"{adr.quartier or ''}, {adr.ville or ''}, Cameroun".strip(", "))
        req = urllib.request.Request(
            f"https://nominatim.openstreetmap.org/search?q={q}&format=json&limit=1&countrycodes=cm",
            headers={"User-Agent": "marche-en-ligne/2.0 (geocodage adresse livraison)"})
        data = _json.loads(urllib.request.urlopen(req, timeout=4).read())
        if data:
            adr.latitude  = float(data[0]["lat"])
            adr.longitude = float(data[0]["lon"])
            db.flush()
    except Exception:
        pass

@zones_router.post("/calcul")
def calculer_frais(body: dict, db: Session = Depends(get_db), user=Depends(get_optional_user)):
    """Calcule les frais de livraison (formule combinée distance + poids)
    et les frais de courses applicables (gratuits sur les N premières
    commandes du client connecté)."""
    lat        = body.get("latitude")
    lon        = body.get("longitude")
    adresse_id = body.get("adresse_id")
    poids_kg   = float(body.get("poids_kg") or 0)

    if adresse_id:
        adr = db.query(Adresse).filter(Adresse.id == adresse_id).first()
        if adr:
            geocoder_adresse(adr, db)  # géocodage silencieux si coordonnées absentes
            if adr.latitude and adr.longitude:
                try: db.commit()  # persiste pour ne pas re-géocoder à chaque calcul
                except Exception: db.rollback()
                lat = float(adr.latitude)
                lon = float(adr.longitude)

    frais_courses, restantes = frais_courses_pour(db, user.id if user else None)

    if lat is None or lon is None:
        return {"frais_fcfa": 1000, "frais_total": 1000, "distance_km": None,
                "message": "Coordonnées manquantes — tarif forfaitaire",
                "frais_base": 1000, "part_distance": 0, "part_poids": 0,
                "majoration": 0, "est_pointe": False, "poids_kg": poids_kg,
                "frais_courses_fcfa": frais_courses,
                "courses_gratuites_restantes": restantes}

    dep_lat, dep_lon, pa = point_depart(db, lat, lon)
    dist   = haversine(dep_lat, dep_lon, lat, lon)
    now    = heure_cameroun()
    pointe = est_heure_pointe(now)
    d      = detail_frais(dist, pointe, db, poids_kg)
    # Alias frais_fcfa pour compatibilité frontend
    d["frais_fcfa"] = d["frais_total"]
    d["point_depart"] = pa.nom if pa else "Marché Mokolo"
    d["frais_courses_fcfa"] = frais_courses
    d["courses_gratuites_restantes"] = restantes
    return d

# ══════════════════════════════════════════════
# UPLOADS D'IMAGES (utilisateurs authentifiés)
# ══════════════════════════════════════════════
upload_router = APIRouter(prefix="/uploads", tags=["Uploads"])
UPLOADS_ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), "uploads")
IMG_EXT = (".jpg", ".jpeg", ".jfif", ".pjpeg", ".pjp", ".png", ".webp", ".gif", ".avif", ".bmp")
IMG_MAX = 5 * 1024 * 1024  # 5 Mo

async def _save_image(file: UploadFile, sous_dossier: str) -> str:
    ext = os.path.splitext(file.filename or "")[1].lower() or ".jpg"
    if ext not in IMG_EXT:
        raise HTTPException(400, f"Format image non supporté ({ext or 'aucun'}) — utilisez jpg, png, webp, gif, avif ou bmp")
    contents = await file.read()
    if len(contents) > IMG_MAX:
        raise HTTPException(400, "Image trop lourde (max 5 Mo)")
    dossier = os.path.join(UPLOADS_ROOT, sous_dossier)
    os.makedirs(dossier, exist_ok=True)
    fname = f"{uuid.uuid4().hex}{ext}"
    with open(os.path.join(dossier, fname), "wb") as f:
        f.write(contents)
    return f"/uploads/{sous_dossier}/{fname}"

@upload_router.post("/avatar")
async def upload_avatar(file: UploadFile = File(...), db: Session = Depends(get_db), user=Depends(get_current_user)):
    """Photo de profil — tous les rôles (client, livreur, agent, admin)."""
    url = await _save_image(file, "avatars")
    # Supprime l'ancienne photo locale
    if user.avatar_url and user.avatar_url.startswith("/uploads/"):
        old = os.path.join(UPLOADS_ROOT, *user.avatar_url.split("/")[2:])
        if os.path.exists(old):
            try: os.remove(old)
            except OSError: pass
    user.avatar_url = url
    db.commit()
    return {"ok": True, "avatar_url": url}

@upload_router.post("/image-suggestion")
async def upload_image_suggestion(file: UploadFile = File(...), _=Depends(get_current_user)):
    """Photo d'une suggestion de produit (client ou admin qui ajuste)."""
    return {"ok": True, "image_url": await _save_image(file, "suggestions")}

# ══════════════════════════════════════════════
# SUGGESTIONS PRODUITS (client)
# ══════════════════════════════════════════════
suggest_router = APIRouter(prefix="/suggestions", tags=["Suggestions"])

@suggest_router.get("/")
def liste_suggestions_public(
    section: Optional[str] = None,
    statut: str = "approuvee",
    page: int = 1,
    db: Session = Depends(get_db)
):
    """Suggestions approuvées visibles de tous."""
    q = db.query(SuggestionProduit).filter(SuggestionProduit.statut == statut)
    if section:
        q = q.join(Section).filter(Section.code == section)
    total = q.count()
    items = q.order_by(SuggestionProduit.votes.desc(), SuggestionProduit.created_at.desc()).offset((page-1)*20).limit(20).all()
    return {"total": total, "items": [_fmt_suggestion(s) for s in items]}

@suggest_router.get("/mes-suggestions")
def mes_suggestions(db: Session = Depends(get_db), user=Depends(get_current_user)):
    items = (db.query(SuggestionProduit)
             .filter(SuggestionProduit.client_id == user.id)
             .order_by(SuggestionProduit.created_at.desc()).all())
    return [_fmt_suggestion(s) for s in items]

@suggest_router.get("/en-attente")
def suggestions_en_attente(page: int = 1, db: Session = Depends(get_db)):
    """Suggestions visibles en attente (pour vote communautaire)."""
    q = (db.query(SuggestionProduit)
         .filter(SuggestionProduit.statut == "en_attente")
         .order_by(SuggestionProduit.votes.desc(), SuggestionProduit.created_at.desc()))
    total = q.count()
    items = q.offset((page-1)*20).limit(20).all()
    return {"total": total, "items": [_fmt_suggestion(s) for s in items]}

@suggest_router.post("/")
def creer_suggestion(body: dict, db: Session = Depends(get_db), user=Depends(get_current_user)):
    nom = (body.get("nom") or "").strip()
    if not nom or len(nom) < 2:
        raise HTTPException(400, "Nom du produit requis (min 2 caractères)")
    section_code = body.get("section_code")
    section = db.query(Section).filter(Section.code == section_code).first() if section_code else None
    if not section:
        section = db.query(Section).first()

    # Vérification doublon (même nom, même section, en attente ou approuvée)
    doublon = (db.query(SuggestionProduit)
               .filter(func.lower(SuggestionProduit.nom) == nom.lower(),
                       SuggestionProduit.section_id == section.id,
                       SuggestionProduit.statut.in_(["en_attente", "approuvee"])).first())
    if doublon:
        # Vote automatique sur le doublon
        vote_exist = db.query(VoteSuggestion).filter(
            VoteSuggestion.suggestion_id == doublon.id,
            VoteSuggestion.client_id == user.id).first()
        if not vote_exist:
            db.add(VoteSuggestion(suggestion_id=doublon.id, client_id=user.id))
            doublon.votes = (doublon.votes or 1) + 1
            db.commit()
        return {"message": "Ce produit a déjà été suggéré. Votre vote a été ajouté !", "suggestion_id": str(doublon.id), "is_doublon": True}

    s = SuggestionProduit(
        client_id=user.id,
        section_id=section.id,
        nom=nom,
        description=body.get("description"),
        prix_suggere_fcfa=body.get("prix_suggere_fcfa"),
        image_url=body.get("image_url"),
        est_menu=bool(body.get("est_menu")),
        ingredients_json=[{k: v for k, v in ing.items() if k != 'prix_achat_fcfa'}
                          for ing in (body.get("ingredients") or [])] or None,
    )
    db.add(s)
    db.commit()
    db.refresh(s)
    return {"message": "Suggestion soumise ! Merci de contribuer.", "suggestion_id": str(s.id), "is_doublon": False}

@suggest_router.post("/{sid}/voter")
def voter_suggestion(sid: UUID, db: Session = Depends(get_db), user=Depends(get_current_user)):
    s = db.query(SuggestionProduit).filter(SuggestionProduit.id == sid).first()
    if not s: raise HTTPException(404)
    exist = db.query(VoteSuggestion).filter(VoteSuggestion.suggestion_id == sid, VoteSuggestion.client_id == user.id).first()
    if exist: raise HTTPException(409, "Vous avez déjà voté pour cette suggestion")
    db.add(VoteSuggestion(suggestion_id=sid, client_id=user.id))
    s.votes = (s.votes or 1) + 1
    db.commit()
    return {"votes": s.votes}

def _fmt_suggestion(s: SuggestionProduit):
    return {
        "id": str(s.id),
        "nom": s.nom,
        "description": s.description,
        "prix_suggere_fcfa": s.prix_suggere_fcfa,
        "image_url": s.image_url,
        "est_menu": bool(s.est_menu),
        "ingredients": [{k: v for k, v in ing.items() if k != 'prix_achat_fcfa'}
                        for ing in (s.ingredients_json or [])],
        "statut": s.statut,
        "votes": s.votes,
        "note_admin": s.note_admin,
        "section_nom": s.section.nom if s.section else None,
        "section_code": s.section.code if s.section else None,
        "client_nom": s.client.nom_complet if s.client else None,
        "created_at": s.created_at.isoformat() if s.created_at else None,
    }

# ══════════════════════════════════════════════
# ADMIN — SUGGESTIONS
# ══════════════════════════════════════════════
admin_suggest_router = APIRouter(prefix="/admin/suggestions", tags=["Admin - Suggestions"])

@admin_suggest_router.get("/")
def admin_liste_suggestions(
    statut: str = "en_attente",
    page: int = 1,
    db: Session = Depends(get_db),
    _=Depends(get_current_staff)
):
    q = db.query(SuggestionProduit)
    if statut != "toutes":
        q = q.filter(SuggestionProduit.statut == statut)
    total = q.count()
    items = q.order_by(SuggestionProduit.votes.desc(), SuggestionProduit.created_at.desc()).offset((page-1)*20).limit(20).all()
    return {"total": total, "items": [_fmt_suggestion(s) for s in items]}

@admin_suggest_router.put("/{sid}/approuver")
def admin_approuver(sid: UUID, body: dict = None, db: Session = Depends(get_db), admin=Depends(get_current_staff)):
    body = body or {}
    s = db.query(SuggestionProduit).filter(SuggestionProduit.id == sid).first()
    if not s: raise HTTPException(404)
    if s.statut != "en_attente": raise HTTPException(400, f"Suggestion déjà traitée ({s.statut})")

    section = db.query(Section).filter(Section.id == s.section_id).first()
    nom_final  = body.get("nom", s.nom).strip()
    prix_final = body.get("prix_fcfa", s.prix_suggere_fcfa) or 0
    desc_final = body.get("description", s.description)

    # Créer le slug
    slug_base = nom_final.lower().replace(" ", "-").replace("'", "").replace("(", "").replace(")", "")
    import re
    slug_base = re.sub(r"[^a-z0-9\-]", "", slug_base)
    slug = slug_base
    cpt = 1
    while db.query(Produit).filter(Produit.slug == slug).first():
        slug = f"{slug_base}-{cpt}"; cpt += 1

    est_menu   = bool(body.get("est_menu", s.est_menu))
    image_finale = body.get("image_url") or s.image_url
    ingredients  = body.get("ingredients")
    if ingredients is None:
        ingredients = s.ingredients_json or []

    from app.api.routes import _valider_prix_achat
    _valider_prix_achat(body, obligatoire=not est_menu)
    if est_menu:
        for ing in ingredients:
            if (ing.get('nom') or '').strip():
                _valider_prix_achat(ing, obligatoire=True, ingredient=True)

    prod = Produit(
        prix_achat_fcfa=body.get('prix_achat_fcfa') if not est_menu else None,
        section_id=s.section_id,
        nom=nom_final,
        slug=slug,
        description=desc_final,
        prix_base_fcfa=prix_final,
        image_url=image_finale,
        est_menu=est_menu,
        est_nouveau=True,
        est_actif=True,
    )
    db.add(prod)
    db.flush()

    # Ingrédients du menu (suggérés par le client, ajustables par l'admin)
    if est_menu:
        for i, ing in enumerate(ingredients):
            if not (ing.get("nom") or "").strip():
                continue
            db.add(Ingredient(
                produit_id=prod.id,
                nom=ing["nom"].strip()[:120],
                description=(ing.get("description") or "")[:300] or None,
                est_obligatoire=bool(ing.get("est_obligatoire")),
                type_saisie=ing.get("type_saisie") or "quantite",
                unite=ing.get("unite") or "unite",
                quantite_defaut=ing.get("quantite_defaut") or 1,
                quantite_min=ing.get("quantite_min") or 0,
                quantite_max=ing.get("quantite_max"),
                prix_min_fcfa=ing.get("prix_min_fcfa") or 0,
                prix_max_fcfa=ing.get("prix_max_fcfa"),
                prix_defaut_fcfa=ing.get("prix_defaut_fcfa") or 0,
                prix_achat_fcfa=ing['prix_achat_fcfa'],
                ordre=ing.get("ordre", i),
                actif=True,
            ))

    # Menu : le prix est calculé depuis la composition (Σ prix aux quantités
    # par défaut), jamais saisi — cohérent avec la fiche qui facture Σ choix.
    if est_menu:
        from app.api.routes import _sync_prix_menu
        _sync_prix_menu(db, prod.id)

    s.statut = "approuvee"
    s.note_admin = body.get("note_admin", "")
    s.produit_cree_id = prod.id

    # +100 pts fidélité pour le client suggérant — le compte est créé si absent
    # (utilisateurs antérieurs à la fidélité ou créés par seed/admin)
    fid = db.query(FideliteCompte).filter(FideliteCompte.utilisateur_id == s.client_id).first()
    if not fid:
        fid = FideliteCompte(utilisateur_id=s.client_id)
        db.add(fid); db.flush()
    fid.points_actuels += 100
    fid.points_totaux  += 100
    db.add(FideliteTransaction(
        compte_id=fid.id, type="suggestion_approuvee", points=100,
        solde_apres=fid.points_actuels,
        description=f"Suggestion '{nom_final}' approuvée"
    ))

    db.add(Notification(
        destinataire_id=s.client_id, type="suggestion_approuvee",
        titre="🎉 Votre suggestion a été approuvée !",
        corps=f"'{nom_final}' est maintenant disponible dans le catalogue. +100 pts crédités !",
        donnees_json={"produit_id": str(prod.id)}
    ))
    db.commit()
    return {"message": "Suggestion approuvée et produit créé", "produit_id": str(prod.id)}

@admin_suggest_router.put("/{sid}/rejeter")
def admin_rejeter(sid: UUID, body: dict = None, db: Session = Depends(get_db), _=Depends(get_current_staff)):
    body = body or {}
    s = db.query(SuggestionProduit).filter(SuggestionProduit.id == sid).first()
    if not s: raise HTTPException(404)
    s.statut = "rejetee"
    s.note_admin = body.get("note_admin", "")
    db.add(Notification(
        destinataire_id=s.client_id, type="suggestion_rejetee",
        titre="Suggestion non retenue",
        corps=f"Votre suggestion '{s.nom}' n'a pas été retenue. {s.note_admin or ''}",
    ))
    db.commit()
    return {"message": "Suggestion rejetée"}

# ══════════════════════════════════════════════
# ADMIN — GESTION PRIX PRODUITS
# ══════════════════════════════════════════════
admin_prix_router = APIRouter(prefix="/admin/prix", tags=["Admin - Prix"])

@admin_prix_router.get("/")
def get_tous_prix(
    section: Optional[str] = None,
    q: Optional[str] = None,
    page: int = 1,
    db: Session = Depends(get_db),
    _=Depends(get_current_staff)
):
    query = (db.query(Produit)
             .join(Section, Produit.section_id == Section.id)
             .options(joinedload(Produit.section))
             .filter(Produit.deleted_at.is_(None)))
    if section:
        query = query.filter(Section.code == section)
    if q:
        query = query.filter(func.lower(Produit.nom).contains(q.lower()))
    total = query.count()
    produits = query.order_by(Section.ordre, Produit.nom).offset((page-1)*50).limit(50).all()
    return {
        "total": total,
        "produits": [{
            "id": str(p.id), "nom": p.nom, "slug": p.slug,
            "prix_base_fcfa": p.prix_base_fcfa,
            "prix_achat_fcfa": p.prix_achat_fcfa,
            "prix_max_fcfa": p.prix_max_fcfa,
            "est_actif": p.est_actif, "est_populaire": p.est_populaire,
            "est_menu": p.est_menu, "stock_dispo": p.stock_dispo,
            "section_nom": p.section.nom if p.section else None,
            "section_code": p.section.code if p.section else None,
            "section_id": str(p.section_id) if p.section_id else None,
            "description": p.description,
            "image_url": p.image_url,
        } for p in produits]
    }

@admin_prix_router.put("/{produit_id}")
def update_prix(produit_id: UUID, body: dict, db: Session = Depends(get_db), admin=Depends(get_current_staff)):
    from app.api.routes import _valider_prix_achat, _notifier_retour_stock
    prod = db.query(Produit).filter(Produit.id == produit_id).first()
    if not prod: raise HTTPException(404)
    _valider_prix_achat(body, prod, obligatoire=not prod.est_menu and body != {'est_actif': False})

    nouveau_prix = body.get("prix_base_fcfa")
    if nouveau_prix is not None and nouveau_prix != prod.prix_base_fcfa:
        ancien = prod.prix_base_fcfa or 0
        variation = round(((nouveau_prix - ancien) / ancien * 100), 2) if ancien else 0
        db.add(HistoriquePrix(
            produit_id=prod.id,
            admin_id=admin.id,
            ancien_prix=ancien,
            nouveau_prix=nouveau_prix,
            variation_pct=variation,
            raison=body.get("raison", "Mise à jour manuelle")
        ))
        prod.prix_base_fcfa = nouveau_prix

    etait_rupture = not prod.stock_dispo
    for field in ("prix_max_fcfa", "est_actif", "est_populaire", "est_nouveau", "stock_dispo",
                  "image_url", "nom", "description", "prix_achat_fcfa"):
        if field in body:
            setattr(prod, field, body[field])
    if etait_rupture and prod.stock_dispo:
        _notifier_retour_stock(db, prod)

    db.commit()
    return {"ok": True, "nouveau_prix": prod.prix_base_fcfa}

@admin_prix_router.post("/bulk-update")
def bulk_update_prix(body: dict, db: Session = Depends(get_db), admin=Depends(get_current_staff)):
    """Mise à jour en masse : +/- % ou valeur fixe sur toute une section."""
    section_code = body.get("section_code")
    mode         = body.get("mode", "pourcentage")  # pourcentage | fixe
    valeur       = body.get("valeur", 0)
    raison       = body.get("raison", "Mise à jour en masse")

    query = db.query(Produit).filter(Produit.deleted_at.is_(None))
    if section_code:
        query = query.join(Section).filter(Section.code == section_code)

    produits = query.all()
    mis_a_jour = 0
    menus_ignores = 0
    for p in produits:
        if p.est_menu:
            # Un menu a un prix dérivé : on propage la variation en %
            # aux prix de ses ingrédients (min/défaut/max), puis resync.
            if mode == "pourcentage" and valeur != 0:
                ancien = p.prix_base_fcfa or 0
                ings = db.query(Ingredient).filter(
                    Ingredient.produit_id == p.id, Ingredient.actif == True).all()
                for ing in ings:
                    for f in ("prix_min_fcfa", "prix_defaut_fcfa", "prix_max_fcfa"):
                        v = getattr(ing, f)
                        if v is not None:
                            setattr(ing, f, max(0, int(v * (1 + valeur / 100))))
                if ings:
                    from app.api.routes import _sync_prix_menu
                    _sync_prix_menu(db, p.id)
                    nouveau = p.prix_base_fcfa or 0
                    variation = round(((nouveau - ancien) / ancien * 100), 2) if ancien else 0
                    db.add(HistoriquePrix(
                        produit_id=p.id, admin_id=admin.id,
                        ancien_prix=ancien, nouveau_prix=nouveau,
                        variation_pct=variation, raison=raison
                    ))
                    mis_a_jour += 1
                    continue
            menus_ignores += 1
            continue
        ancien = p.prix_base_fcfa or 0
        if mode == "pourcentage":
            nouveau = max(0, int(ancien * (1 + valeur / 100)))
        else:
            nouveau = max(0, int(ancien + valeur))
        if nouveau != ancien:
            variation = round(((nouveau - ancien) / ancien * 100), 2) if ancien else 0
            db.add(HistoriquePrix(
                produit_id=p.id, admin_id=admin.id,
                ancien_prix=ancien, nouveau_prix=nouveau,
                variation_pct=variation, raison=raison
            ))
            p.prix_base_fcfa = nouveau
            mis_a_jour += 1

    db.commit()
    return {"ok": True, "mis_a_jour": mis_a_jour, "menus_ignores": menus_ignores}

@admin_prix_router.get("/{produit_id}/historique")
def historique_prix(produit_id: UUID, db: Session = Depends(get_db), _=Depends(get_current_staff)):
    rows = (db.query(HistoriquePrix)
            .filter(HistoriquePrix.produit_id == produit_id)
            .order_by(HistoriquePrix.created_at.desc()).limit(20).all())
    return [{
        "id": str(r.id),
        "ancien_prix": r.ancien_prix,
        "nouveau_prix": r.nouveau_prix,
        "variation_pct": float(r.variation_pct or 0),
        "raison": r.raison,
        "created_at": r.created_at.isoformat() if r.created_at else None,
    } for r in rows]

# ══════════════════════════════════════════════
# ADMIN — ZONES DE LIVRAISON
# ══════════════════════════════════════════════
admin_zones_router = APIRouter(prefix="/admin/zones-livraison", tags=["Admin - Zones"])

@admin_zones_router.get("/")
def admin_get_zones(db: Session = Depends(get_db), _=Depends(get_current_staff)):
    return db.query(ZoneLivraison).order_by(ZoneLivraison.ordre).all()

@admin_zones_router.post("/")
def admin_creer_zone(body: dict, db: Session = Depends(get_db), _=Depends(get_current_staff)):
    if not (body.get("nom") or "").strip():
        raise HTTPException(400, "Nom de zone requis")
    frais_base = int(body.get("frais_base_fcfa") or body.get("frais_fcfa") or 200)
    z = ZoneLivraison(
        nom=body["nom"].strip(),
        ville=body.get("ville", "Yaoundé"),
        distance_min_km=body.get("distance_min_km", 0),
        distance_max_km=body.get("distance_max_km"),
        frais_base_fcfa=frais_base,
        prix_par_km_fcfa=body.get("prix_par_km_fcfa", 50),
        prix_par_kg_fcfa=body.get("prix_par_kg_fcfa", 100),
        majoration_pointe_pct=body.get("majoration_pointe_pct", 20),
        frais_fcfa=body.get("frais_fcfa", frais_base),  # champ legacy
        delai_min=body.get("delai_min", 60),
        delai_max=body.get("delai_max", 90),
        couleur_hex=body.get("couleur_hex", "#6B7280"),
        ordre=body.get("ordre", 0),
        actif=body.get("actif", True),
    )
    db.add(z); db.commit(); db.refresh(z)
    return z

@admin_zones_router.put("/{zone_id}")
def admin_update_zone(zone_id: UUID, body: dict, db: Session = Depends(get_db), _=Depends(get_current_staff)):
    z = db.query(ZoneLivraison).filter(ZoneLivraison.id == zone_id).first()
    if not z: raise HTTPException(404)
    for k, v in body.items():
        if hasattr(z, k): setattr(z, k, v)
    db.commit()
    return {"ok": True}

@admin_zones_router.delete("/{zone_id}")
def admin_delete_zone(zone_id: UUID, db: Session = Depends(get_db), _=Depends(get_current_staff)):
    z = db.query(ZoneLivraison).filter(ZoneLivraison.id == zone_id).first()
    if not z: raise HTTPException(404)
    db.delete(z); db.commit()
    return {"ok": True}

@admin_zones_router.post("/simuler")
def simuler_frais(body: dict, db: Session = Depends(get_db), _=Depends(get_current_staff)):
    """Simule les frais (formule combinée distance+poids) pour l'outil admin."""
    dist     = float(body.get("distance_km", 0))
    pointe   = bool(body.get("est_pointe", False))
    poids_kg = float(body.get("poids_kg") or 0)
    d = detail_frais(dist, pointe, db, poids_kg)
    d["frais_fcfa"] = d["frais_total"]  # alias
    return d

# ══════════════════════════════════════════════
# ADMIN — SEED CATALOGUE (import produits Oumbemarket)
# ══════════════════════════════════════════════
admin_seed_router = APIRouter(prefix="/admin/seed", tags=["Admin - Seed"])

@admin_seed_router.post("/oumbe")
def seed_oumbe_endpoint(db: Session = Depends(get_db), _=Depends(get_current_admin)):
    """Importe les sections (Épicerie, Entretien, Cosmétique, Ma Liste)
    et les 180 produits Oumbemarket de façon idempotente."""
    from app.services.seed_oumbe_service import run_import
    try:
        recap = run_import(db)
    except Exception as e:
        db.rollback()
        raise HTTPException(500, f"Import échoué: {e}")
    return {"ok": True, **recap}

# ══════════════════════════════════════════════
# PANIER PERSISTÉ (par utilisateur, sync multi-appareils)
# ══════════════════════════════════════════════
panier_router = APIRouter(prefix="/panier", tags=["Panier"])

def _fmt_panier(item: PanierItem) -> dict:
    p = item.produit
    return {
        "key":       item.item_key,
        "quantite":  item.quantite,
        "prixUnit":  item.prix_unitaire,
        "ingredients": item.ingredients or [],
        "note":      item.note,
        # article « au marché » : note obligatoire sur le produit générique — sinon il repartirait dans « AUTRES »
        "custom":    bool(item.note and p and p.slug == "article-personnalise"),
        "selected":  item.selected if item.selected is not None else True,
        "produit": {
            "id": str(item.produit_id),
            "nom": p.nom if p else "?",
            "slug": p.slug if p else "",
            "image_url": p.image_url if p else None,
            "prix_base_fcfa": p.prix_base_fcfa if p else item.prix_unitaire,
            "prix_max_fcfa": p.prix_max_fcfa if p else None,
            "est_menu": bool(p.est_menu) if p else False,
            "stock_dispo": bool(p.est_actif) if p else False,
            "section_id": str(p.section_id) if p and p.section_id else None,
            "poids_kg": float(p.poids_kg) if p and p.poids_kg else 0.5,
        },
    }

@panier_router.get("/")
def mon_panier(db: Session = Depends(get_db), user=Depends(get_current_user)):
    """Panier persisté de l'utilisateur (restauré à la connexion, tous appareils)."""
    items = (db.query(PanierItem).filter(PanierItem.utilisateur_id == user.id)
               .order_by(PanierItem.created_at).all())
    return [_fmt_panier(i) for i in items]

@panier_router.put("/")
def sync_panier(body: dict, db: Session = Depends(get_db), user=Depends(get_current_user)):
    """Remplace le panier serveur par l'état envoyé (le client est la source de vérité).
    Couvre ajout, retrait, changement de quantité et sélection en un seul appel."""
    lignes = body.get("lignes") or []
    db.query(PanierItem).filter(PanierItem.utilisateur_id == user.id).delete()
    for l in lignes:
        prod_id = l.get("produit_id") or (l.get("produit") or {}).get("id")
        if not prod_id:
            continue
        db.add(PanierItem(
            utilisateur_id = user.id,
            item_key       = str(l.get("key") or prod_id)[:80],
            produit_id     = prod_id,
            quantite       = max(1, int(l.get("quantite") or 1)),
            prix_unitaire  = int(l.get("prixUnit") or l.get("prix_unitaire") or 0),
            ingredients    = l.get("ingredients") or [],
            note           = l.get("note"),
            selected       = bool(l.get("selected", True)),
        ))
    db.commit()
    return {"ok": True, "count": len(lignes)}

@panier_router.delete("/{item_key}")
def retirer_item_panier(item_key: str, db: Session = Depends(get_db), user=Depends(get_current_user)):
    """Retire une ligne précise du panier persisté."""
    db.query(PanierItem).filter(
        PanierItem.utilisateur_id == user.id,
        PanierItem.item_key == item_key).delete()
    db.commit()
    return {"ok": True}

@panier_router.delete("/")
def vider_panier(db: Session = Depends(get_db), user=Depends(get_current_user)):
    """Vide entièrement le panier persisté."""
    db.query(PanierItem).filter(PanierItem.utilisateur_id == user.id).delete()
    db.commit()
    return {"ok": True}

# ──────────────────────────────────────────────
# SEO : sitemap des pages produit (relais Vercel /sitemap-produits.xml)
# ──────────────────────────────────────────────
seo_router = APIRouter(tags=["SEO"])

@seo_router.get("/sitemap-produits.xml")
def sitemap_produits(db: Session = Depends(get_db)):
    """Sitemap dynamique des produits actifs — indexation Google des fiches."""
    base = os.getenv("FRONTEND_URL", "https://comebuy.shop").rstrip("/")
    produits = db.query(Produit).filter(
        Produit.est_actif == True, Produit.deleted_at == None
    ).all()
    urls = []
    for p in produits:
        lastmod = f"\n    <lastmod>{p.updated_at.date().isoformat()}</lastmod>" if p.updated_at else ""
        urls.append(
            f'  <url>\n    <loc>{base}/produit/{p.slug}</loc>{lastmod}\n'
            f'    <changefreq>weekly</changefreq>\n    <priority>0.7</priority>\n  </url>'
        )
    xml = ('<?xml version="1.0" encoding="UTF-8"?>\n'
           '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
           + "\n".join(urls) + "\n</urlset>\n")
    return Response(content=xml, media_type="application/xml")
