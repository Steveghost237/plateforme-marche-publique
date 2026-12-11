#!/bin/bash
set -e

echo "=== Demarrage ComeBuy API ==="
python migrate_prix_achat.py

# 1. Créer les tables + comptes de base (idempotent)
echo "[1/3] Initialisation tables et comptes..."
python scripts/seed/create_tables_and_seed.py

# 1b. Migrations de schéma sur tables EXISTANTES — doit passer AVANT toute
#     requête ORM (create_all crée les tables manquantes, pas les colonnes)
echo "[1b/3] Migrations de schema (colonnes)..."
python migrate_frais_courses.py
python migrate_delais_zones.py
python migrate_corbeille.py

# 2. Seeder le catalogue uniquement si la table produits est vide
echo "[2/3] Verification catalogue produits..."
PRODUCT_COUNT=$(python -c "
import sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath('.')))
from app.core.database import SessionLocal
from app.models.models import Produit
db = SessionLocal()
try:
    count = db.query(Produit).count()
    print(count)
finally:
    db.close()
" 2>/dev/null || echo "0")
PRODUCT_COUNT=${PRODUCT_COUNT:-0}

if [ "$PRODUCT_COUNT" -eq "0" ]; then
  echo "   Catalogue vide - chargement initial des produits..."
  python scripts/seed/seed_produits.py
  python scripts/images/update_boissons_images.py
  python scripts/images/update_menus_images_v2.py
  python scripts/images/update_fruits_epices_images.py
  python scripts/images/update_boulangerie_images.py
  python scripts/maintenance/fix_menus_ingredients_and_images.py
  python scripts/maintenance/migrate_extras.py
  echo "   Catalogue charge avec succes."
else
  echo "   Catalogue deja present ($PRODUCT_COUNT produits) - seed ignore."
fi

# 2b. Témoignages page d'accueil (idempotent, insère uniquement si vide)
echo "[2b/3] Vérification témoignages..."
python seed_temoignages.py

# 2c. Remplacer les ingrédients génériques des menus par de vraies recettes
#     (n'agit que sur les menus encore 100% génériques — sûr en prod)
echo "[2c/3] Vérification ingrédients menus..."
python fix_ingredients_menus.py

# 2d. Récompenses fidélité (idempotent, insère uniquement si vide)
echo "[2d/3] Vérification récompenses fidélité..."
python seed_recompenses.py

# 2e. Points d'achat (marchés) + colonnes point_achat_id + agent test
#     (migration idempotente — ajoute les colonnes si absentes, seed les marchés)
echo "[2e/3] Migration points d'achat..."
python migrate_points_achat.py
python migrate_poids_produits.py
python migrate_ingredients_bornes.py
python migrate_otp_cooldown.py

# 2e-bis. Régularisation gains livreur (livraison offerte) — idempotent :
#     ne touche que les commandes liées à un avantage livraison avec frais = 0.
echo "[2e-bis/3] Regularisation gains livreur..."
python migrate_gains_livreur_avantages.py --apply
python migrate_a_encaisser.py

# 2f. Zones de livraison par défaut (idempotent — n'insère que les zones absentes)
echo "[2f/3] Verification zones de livraison..."
python seed_zones_livraison.py
python migrate_marches.py

# 2f-bis. Produits historiques repassés disponibles (pas de gestion de stock)
echo "[2f-bis/3] Remise en stock des produits..."
python migrate_stock_dispo.py
python migrate_alerte_stock.py

# 2g. Alignement des images produits sur l'état audité (idempotent,
#     n'écrase jamais un upload admin /uploads/)
echo "[2g/3] Alignement images produits..."
python fix_produit_images.py

# 2h. Resynchronisation des prix de menus depuis leurs ingrédients
#     (base = Σ prix défaut, max = Σ prix max — valeurs dérivées)
echo "[2h/3] Resynchronisation prix menus..."
python sync_menus_prix.py

# 3. Démarrer Uvicorn
echo "[3/3] Demarrage du serveur Uvicorn..."
exec uvicorn app.main:app --host 0.0.0.0 --port "${PORT:-8000}"
