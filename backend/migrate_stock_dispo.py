"""migrate_stock_dispo.py — Tous les produits redeviennent disponibles.

Des produits historiques portent stock_dispo=False (données d'origine) alors
que la plateforme n'a pas de gestion de stock : ils s'affichent en « rupture »
dans le catalogue. Idempotent — n'écrase rien, remet juste le flag à True."""
from app.core.database import SessionLocal
from app.models.models import Produit

db = SessionLocal()
nb = db.query(Produit).filter(Produit.stock_dispo.is_(False)).update(
    {Produit.stock_dispo: True}, synchronize_session=False)
db.commit()
print(f"{nb} produit(s) repassé(s) en stock_dispo=True")
