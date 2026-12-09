"""Corbeille : archivage JSON des entités purgées via Maintenance.

Chaque entité supprimée (commande complète ou compte client complet) est
sérialisée dans `archives_purge` AVANT sa suppression physique. Une purge
ou un import forme un `lot_id` — les données sont ensuite consultables,
exportables, restaurables unitairement ou par lot, jusqu'à la suppression
définitive manuelle de l'archive."""
import json
from datetime import datetime, date, time
from decimal import Decimal
from uuid import UUID, uuid4

from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.models.models import (
    ArchivePurge, Commande, CommandeLigne, CommandeIngredient, Paiement,
    Evaluation, Utilisateur, Adresse, PanierItem, FideliteCompte,
    FideliteTransaction, FideliteAvantage, ListeFavorite, ListeFavoriteLigne,
    SuggestionProduit, VoteSuggestion, Notification,
    Produit, Section, Ingredient, Livreur, PointAchat, FideliteRecompense,
)

# ── Sérialisation générique (colonnes SQLAlchemy → JSON) ───────

def _ser(v):
    if isinstance(v, (datetime, date, time)): return v.isoformat()
    if isinstance(v, UUID):  return str(v)
    if isinstance(v, Decimal): return float(v)
    if isinstance(v, (bytes, bytearray)): return None
    return v


def _row(obj):
    return {c.name: _ser(getattr(obj, c.name)) for c in obj.__table__.columns}


def _de(col, v):
    if v is None: return None
    try:
        t = col.type.python_type
    except NotImplementedError:
        return v
    try:
        if t is datetime:  return datetime.fromisoformat(str(v).replace("Z", "+00:00"))
        if t is date:      return date.fromisoformat(v)
        if t is time:      return time.fromisoformat(v)
        if t is UUID:      return UUID(str(v))
        if t is Decimal:   return Decimal(str(v))
    except (ValueError, TypeError, AttributeError):
        return v
    return v


def _inst(model, data):
    cols = {c.name: c for c in model.__table__.columns}
    return model(**{k: _de(cols[k], v) for k, v in (data or {}).items() if k in cols})


def _ins_si_absent(db, model, data):
    """Insère une ligne reconstruite si son id n'existe pas déjà."""
    pk = model.__table__.primary_key.columns.values()[0].name
    if db.query(model).filter(getattr(model, pk) == data.get(pk)).count():
        return False
    db.add(_inst(model, data))
    return True


def _existe(db, model, pk_val):
    """La cible d'une FK existe-t-elle ? (protège PostgreSQL : contrairement
    à SQLite local, les FK y sont réellement vérifiées)."""
    if pk_val in (None, ""):
        return False
    return db.query(model).filter(model.id == pk_val).count() > 0


def _sans_fk_mortes(db, data, fks):
    """Met à NULL les FK NULLABLES pointant vers des lignes absentes.
    (colonne → modèle cible) — la ligne elle-même est conservée."""
    d = dict(data)
    for col, model in fks:
        if d.get(col) is not None and not _existe(db, model, d[col]):
            d[col] = None
    return d

# ── Archivage ──────────────────────────────────────────────────

def _archive(db, type_, reference, resume, donnees, lot_id, admin_id):
    a = ArchivePurge(lot_id=lot_id, type=type_, reference=reference,
                     resume=resume, donnees=donnees, cree_par_id=admin_id)
    db.add(a)
    return a


def archiver_commande(db, cmd, lot_id, admin_id):
    client = db.query(Utilisateur).filter(Utilisateur.id == cmd.client_id).first()
    donnees = {
        "commande":    _row(cmd),
        "lignes":      [_row(l) for l in cmd.lignes],
        "ingredients": [_row(i) for l in cmd.lignes for i in l.ingredients_cmd],
        "paiements":   [_row(p) for p in db.query(Paiement).filter(Paiement.commande_id == cmd.id)],
        "evaluations": [_row(e) for e in db.query(Evaluation).filter(Evaluation.commande_id == cmd.id)],
        "adresse":     _row(cmd.adresse) if cmd.adresse else None,
        "client_id":   str(cmd.client_id),
        "client_ref":  {"nom_complet": client.nom_complet if client else None,
                        "telephone":   client.telephone   if client else None},
    }
    return _archive(db, "commande", cmd.numero, {
        "numero": cmd.numero, "total_fcfa": cmd.total_fcfa, "statut": cmd.statut,
        "client": (client.nom_complet if client else None),
        "nb_articles": len(cmd.lignes),
    }, donnees, lot_id, admin_id)


def archiver_client(db, u, lot_id, admin_id):
    compte = db.query(FideliteCompte).filter(FideliteCompte.utilisateur_id == u.id).first()
    listes = db.query(ListeFavorite).filter(ListeFavorite.utilisateur_id == u.id).all()
    donnees = {
        "utilisateur":  _row(u),
        "adresses":     [_row(a) for a in db.query(Adresse).filter(Adresse.utilisateur_id == u.id)],
        "panier_items": [_row(p) for p in db.query(PanierItem).filter(PanierItem.utilisateur_id == u.id)],
        "fidelite_compte":       _row(compte) if compte else None,
        "fidelite_transactions": [_row(t) for t in db.query(FideliteTransaction)
                                  .filter(FideliteTransaction.compte_id == (compte.id if compte else None))] if compte else [],
        "fidelite_avantages":    [_row(a) for a in db.query(FideliteAvantage)
                                  .filter(FideliteAvantage.compte_id == (compte.id if compte else None))] if compte else [],
        "listes_favorites": [
            {**_row(l), "lignes": [_row(x) for x in db.query(ListeFavoriteLigne)
                                   .filter(ListeFavoriteLigne.liste_id == l.id)]}
            for l in listes],
        "suggestions":  [_row(s) for s in db.query(SuggestionProduit)
                         .filter(SuggestionProduit.client_id == u.id,
                                 SuggestionProduit.statut != "approuvee")],
        "votes":        [_row(v) for v in db.query(VoteSuggestion)
                         .filter(VoteSuggestion.client_id == u.id)],
        "notifications": [_row(n) for n in db.query(Notification)
                          .filter(Notification.destinataire_id == u.id)],
    }
    return _archive(db, "client", u.telephone or u.nom_complet or str(u.id), {
        "nom_complet": u.nom_complet, "telephone": u.telephone,
        "nb_adresses": len(donnees["adresses"]),
        "nb_suggestions": len(donnees["suggestions"]),
    }, donnees, lot_id, admin_id)

# ── Restauration ───────────────────────────────────────────────

def _ins_liens_commandes(db, d):
    """Lignes fidélité liées à des commandes (FK → commandes). Appelé après
    restauration des commandes du lot ; si la commande visée manque encore,
    le lien est mis à NULL plutôt que de faire échouer la restauration."""
    for r in d.get("fidelite_transactions") or []:
        r2 = _sans_fk_mortes(db, r, [("commande_id", Commande)])
        _ins_si_absent(db, FideliteTransaction, r2)
    for r in d.get("fidelite_avantages") or []:
        r2 = _sans_fk_mortes(db, r, [("commande_id", Commande),
                                     ("recompense_id", FideliteRecompense)])
        _ins_si_absent(db, FideliteAvantage, r2)


def restaurer_archive(db: Session, archive: ArchivePurge, liens_commandes: bool = True):
    """Reconstruit l'entité dans les tables opérationnelles.
    L'archive est conservée (historique) et marquée restauree_at.
    liens_commandes=False (passage 1 d'un lot) : les lignes fidélité liées à
    des commandes sont différées — la commande peut être dans le même lot."""
    d = archive.donnees
    if archive.type == "client":
        u = d["utilisateur"]
        if db.query(Utilisateur).filter(Utilisateur.id == u["id"]).count():
            raise HTTPException(409, "Ce compte client existe déjà — rien à restaurer")
        # Unicité métier : téléphone/email réattribués à un autre compte
        for col, lib in (("telephone", "ce téléphone"), ("email", "cet email")):
            if u.get(col) and db.query(Utilisateur).filter(
                    getattr(Utilisateur, col) == u[col],
                    Utilisateur.id != u["id"]).count():
                raise HTTPException(409, f"Impossible de restaurer : {lib} "
                                         "est déjà utilisé par un autre compte")
        u2 = _sans_fk_mortes(db, u, [("point_achat_id", PointAchat)])
        db.add(_inst(Utilisateur, u2))
        for r in d.get("adresses") or []:
            _ins_si_absent(db, Adresse, r)
        for r in d.get("panier_items") or []:
            if _existe(db, Produit, r.get("produit_id")):
                _ins_si_absent(db, PanierItem, r)
        if d.get("fidelite_compte"):
            _ins_si_absent(db, FideliteCompte, d["fidelite_compte"])
        for l in d.get("listes_favorites") or []:
            l2 = {k: v for k, v in l.items() if k != "lignes"}
            if _ins_si_absent(db, ListeFavorite, l2):
                for r in (l.get("lignes") or []):
                    if _existe(db, Produit, r.get("produit_id")):
                        _ins_si_absent(db, ListeFavoriteLigne, r)
        for r in d.get("suggestions") or []:
            r2 = _sans_fk_mortes(db, r, [("produit_cree_id", Produit)])
            if _existe(db, Section, r2.get("section_id")):
                _ins_si_absent(db, SuggestionProduit, r2)
        for r in d.get("votes") or []:
            if _existe(db, SuggestionProduit, r.get("suggestion_id")):
                _ins_si_absent(db, VoteSuggestion, r)
        for r in d.get("notifications") or []:
            _ins_si_absent(db, Notification, r)
        if liens_commandes:
            _ins_liens_commandes(db, d)

    elif archive.type == "commande":
        c = d["commande"]
        if db.query(Commande).filter(Commande.id == c["id"]).count():
            raise HTTPException(409, "Cette commande existe déjà — rien à restaurer")
        if db.query(Commande).filter(Commande.numero == c["numero"],
                                    Commande.id != c["id"]).count():
            raise HTTPException(409, f"Le numéro {c['numero']} est déjà attribué "
                                     "à une autre commande")
        if not db.query(Utilisateur).filter(Utilisateur.id == c["client_id"]).count():
            raise HTTPException(409, "Le client de cette commande n'existe plus — "
                                     "restaurez d'abord son compte depuis la corbeille")
        if d.get("adresse"):
            # utilisateur_id est NOT NULL sur adresses : si le propriétaire
            # manque, on saute l'adresse (adresse_id commande sera NULLifié)
            if _existe(db, Utilisateur, d["adresse"].get("utilisateur_id")):
                _ins_si_absent(db, Adresse, d["adresse"])
        c2 = _sans_fk_mortes(db, c, [("livreur_id", Livreur),
                                     ("point_achat_id", PointAchat),
                                     ("adresse_id", Adresse),
                                     ("preparee_par_id", Utilisateur)])
        db.add(_inst(Commande, c2))
        for r in d.get("lignes") or []:
            if _existe(db, Produit, r.get("produit_id")) \
                    and _existe(db, Section, r.get("section_id")):
                _ins_si_absent(db, CommandeLigne, r)
        for r in d.get("ingredients") or []:
            if _existe(db, Ingredient, r.get("ingredient_id")) \
                    and _existe(db, CommandeLigne, r.get("ligne_id")):
                _ins_si_absent(db, CommandeIngredient, r)
        for r in d.get("paiements") or []:
            _ins_si_absent(db, Paiement, r)
        for r in d.get("evaluations") or []:
            if _existe(db, Livreur, r.get("livreur_id")):
                _ins_si_absent(db, Evaluation, r)
    else:
        raise HTTPException(400, f"Type d'archive inconnu : {archive.type}")

    archive.restauree_at = datetime.utcnow()
    db.commit()
    return {"ok": True, "restaure": archive.reference}

# ── Export / Import ────────────────────────────────────────────

EXPORT_VERSION = 1


def exporter_entrees(db: Session) -> dict:
    """Toutes les données purgeables vivantes, au format corbeille —
    réimportable tel quel."""
    entrees = []
    for c in db.query(Commande).all():
        donnees = {
            "commande":    _row(c),
            "lignes":      [_row(l) for l in c.lignes],
            "ingredients": [_row(i) for l in c.lignes for i in l.ingredients_cmd],
            "paiements":   [_row(p) for p in db.query(Paiement).filter(Paiement.commande_id == c.id)],
            "evaluations": [_row(e) for e in db.query(Evaluation).filter(Evaluation.commande_id == c.id)],
            "adresse":     _row(c.adresse) if c.adresse else None,
            "client_id":   str(c.client_id),
        }
        entrees.append({"type": "commande", "reference": c.numero,
                        "resume": {"total_fcfa": c.total_fcfa, "statut": c.statut},
                        "donnees": donnees})
    for u in db.query(Utilisateur).filter(Utilisateur.role == "client").all():
        compte = db.query(FideliteCompte).filter(FideliteCompte.utilisateur_id == u.id).first()
        listes = db.query(ListeFavorite).filter(ListeFavorite.utilisateur_id == u.id).all()
        entrees.append({"type": "client", "reference": u.telephone or str(u.id),
                        "resume": {"nom_complet": u.nom_complet},
                        "donnees": {
                            "utilisateur":  _row(u),
                            "adresses":     [_row(a) for a in db.query(Adresse).filter(Adresse.utilisateur_id == u.id)],
                            "panier_items": [_row(p) for p in db.query(PanierItem).filter(PanierItem.utilisateur_id == u.id)],
                            "fidelite_compte": _row(compte) if compte else None,
                            "fidelite_transactions": [_row(t) for t in db.query(FideliteTransaction)
                                .filter(FideliteTransaction.compte_id == compte.id)] if compte else [],
                            "fidelite_avantages": [_row(a) for a in db.query(FideliteAvantage)
                                .filter(FideliteAvantage.compte_id == compte.id)] if compte else [],
                            "listes_favorites": [
                                {**_row(l), "lignes": [_row(x) for x in db.query(ListeFavoriteLigne)
                                    .filter(ListeFavoriteLigne.liste_id == l.id)]} for l in listes],
                            "suggestions":  [_row(s) for s in db.query(SuggestionProduit)
                                             .filter(SuggestionProduit.client_id == u.id,
                                                     SuggestionProduit.statut != "approuvee")],
                            "votes":        [_row(v) for v in db.query(VoteSuggestion)
                                             .filter(VoteSuggestion.client_id == u.id)],
                            "notifications": [_row(n) for n in db.query(Notification)
                                              .filter(Notification.destinataire_id == u.id)],
                        }})
    return {"version": EXPORT_VERSION, "exporte_le": datetime.utcnow().isoformat(),
            "nb_entrees": len(entrees), "entrees": entrees}


# ── Sauvegarde COMPLÈTE de la base ─────────────────────────────

def exporter_tout(db: Session) -> dict:
    """Dump JSON de toutes les tables dans l'ordre des dépendances FK
    (metadata.sorted_tables) — réimportable en mode fusion."""
    from app.core.database import Base
    par_table = {}
    for mapper in Base.registry.mappers:
        model = mapper.class_
        par_table[model.__table__.name] = [_row(r) for r in db.query(model).all()]
    ordonnees = {}
    for t in Base.metadata.sorted_tables:
        if t.name in par_table:
            ordonnees[t.name] = par_table.pop(t.name)
    ordonnees.update(par_table)  # tables sans mapper, par précaution
    return {"version": EXPORT_VERSION, "exporte_le": datetime.utcnow().isoformat(),
            "source": "sauvegarde_complete", "nb_tables": len(ordonnees),
            "tables": ordonnees}


def importer_complet(db: Session, payload: dict) -> tuple:
    """Restaure une sauvegarde complète en mode FUSION : insère les lignes
    manquantes (par id) dans l'ordre du fichier — aucune donnée existante
    n'est écrasée ni supprimée. Retourne (insérées, ignorées)."""
    from app.core.database import Base
    tables = payload.get("tables")
    if not isinstance(tables, dict):
        raise HTTPException(400, "Fichier invalide — clé 'tables' manquante")
    modeles = {m.class_.__table__.name: m.class_ for m in Base.registry.mappers}
    inseres, ignores = 0, 0
    for nom, lignes in tables.items():
        model = modeles.get(nom)
        if not model or not isinstance(lignes, list):
            continue
        for data in lignes:
            if isinstance(data, dict) and _ins_si_absent(db, model, data):
                inseres += 1
            else:
                ignores += 1
        db.flush()  # l'ordre du fichier respecte les FK
    db.commit()
    return inseres, ignores


def importer_entrees(db: Session, payload: dict, admin_id) -> int:
    """Importe un export JSON dans la corbeille (nouveau lot).
    Les données ne repartent pas en production : elles arrivent en
    corbeille et se restaurent ensuite unitairement ou par lot."""
    entrees = payload.get("entrees")
    if not isinstance(entrees, list):
        raise HTTPException(400, "Fichier invalide — clé 'entrees' manquante")
    lot_id = uuid4()
    n = 0
    for e in entrees:
        if not isinstance(e, dict) or e.get("type") not in ("commande", "client") \
                or not isinstance(e.get("donnees"), dict):
            continue
        db.add(ArchivePurge(lot_id=lot_id, type=e["type"],
                            reference=str(e.get("reference") or "")[:150],
                            resume=e.get("resume") if isinstance(e.get("resume"), dict) else {},
                            donnees=e["donnees"], cree_par_id=admin_id))
        n += 1
    db.commit()
    return n
