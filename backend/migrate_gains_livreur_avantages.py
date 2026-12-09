"""Régularisation des commandes passées avec l'avantage fidélité « livraison offerte ».

Avant le correctif, l'avantage mettait frais_livraison = 0 — donc le gain du livreur
(calculé sur frais_livraison) était de 0 F alors qu'il faisait la course.

Ce script restaure les frais théoriques (même calcul qu'à la création : distance GPS,
heure de pointe au moment de la commande, poids reconstruit depuis les lignes) et
compense via reduction_points += frais. Le total client ne change PAS :
  total = sous_total + frais - (reduction + frais) = sous_total - reduction  (inchangé)

Usage :
  python migrate_gains_livreur_avantages.py          # dry-run — affiche ce qui serait corrigé
  python migrate_gains_livreur_avantages.py --apply  # applique les corrections
"""
import sys
from datetime import timedelta

from app.core.database import SessionLocal
from app.models.models import Commande, FideliteAvantage, PointAchat, Produit
from app.api.routes_extra import haversine, est_heure_pointe, calculer_frais_livraison, MARCHE_LAT, MARCHE_LON

PRODUIT_TEST = "88a2bd29-d234-4ec8-a35b-6470be95d328"


def frais_theoriques(cmd, db):
    """Reconstruit les frais de livraison théoriques avec la même logique qu'à la création."""
    frais = 1000
    adr = cmd.adresse
    if adr and adr.latitude and adr.longitude:
        pa = cmd.point_achat
        dep_lat = float(pa.latitude) if pa and pa.latitude is not None else MARCHE_LAT
        dep_lon = float(pa.longitude) if pa and pa.longitude is not None else MARCHE_LON
        dist = haversine(dep_lat, dep_lon, float(adr.latitude), float(adr.longitude))
        # Heure de pointe au moment de la création (created_at UTC -> WAT = UTC+1)
        cree_wat = (cmd.created_at.replace(tzinfo=None) if cmd.created_at else None)
        pointe = est_heure_pointe(cree_wat + timedelta(hours=1)) if cree_wat else False
        # Poids reconstruit depuis les lignes (poids moyen produit x quantité)
        poids_kg = 0.0
        for l in cmd.lignes:
            prod = db.get(Produit, l.produit_id)
            if prod and prod.poids_kg:
                poids_kg += float(prod.poids_kg) * (l.quantite or 1)
        frais = calculer_frais_livraison(dist, pointe, db, poids_kg)
        return max(1000, frais), dist
    return 1000, None


def run(apply=False):
    db = SessionLocal()
    try:
        avantages = (db.query(FideliteAvantage)
                     .filter(FideliteAvantage.type_avantage == "livraison",
                             FideliteAvantage.commande_id.isnot(None))
                     .all())
        corrigees = 0
        for av in avantages:
            cmd = db.get(Commande, av.commande_id)
            if not cmd or (cmd.frais_livraison or 0) != 0:
                continue  # déjà correcte (frais > 0) ou introuvable
            # Produit test : la livraison est réellement gratuite, ne pas toucher
            if cmd.lignes and all(str(l.produit_id) == PRODUIT_TEST for l in cmd.lignes):
                print(f"  {cmd.numero} : ignorée (produit test — livraison réellement gratuite)")
                continue

            frais, dist = frais_theoriques(cmd, db)
            print(f"  {cmd.numero} | statut={cmd.statut} | frais: 0 -> {frais} F"
                  + (f" ({dist:.1f} km)" if dist else " (forfait — adresse non géolocalisée)")
                  + f" | réduction: {cmd.reduction_points or 0} -> {(cmd.reduction_points or 0) + frais} F"
                  + f" | total client inchangé: {cmd.total_fcfa} F")
            if apply:
                cmd.frais_livraison = frais
                cmd.reduction_points = (cmd.reduction_points or 0) + frais
                corrigees += 1

        if apply:
            db.commit()
            print(f"\n[OK] {corrigees} commande(s) régularisée(s) — gains livreur restaurés.")
        else:
            print(f"\n(dry-run) Relancer avec --apply pour appliquer.")
    finally:
        db.close()


if __name__ == "__main__":
    run(apply="--apply" in sys.argv)
