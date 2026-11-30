"""Migration : colonnes suggestions_produits.est_menu + ingredients_json.
Idempotent — répare aussi les produits déjà créés depuis des suggestions de
la section menus_ingredients (ils ont été publiés sans est_menu → le bouton
« Gérer les ingrédients » n'apparaissait pas dans Gestion des Prix)."""
from sqlalchemy import text
from app.core.database import engine, SessionLocal


def run():
    with engine.begin() as conn:
        # Compatible PostgreSQL (information_schema au lieu de PRAGMA SQLite)
        result = conn.execute(text(
            "SELECT column_name FROM information_schema.columns "
            "WHERE table_name = 'suggestions_produits' AND table_schema = 'public'"
        ))
        cols = [r[0] for r in result]
        if "est_menu" not in cols:
            conn.execute(text("ALTER TABLE suggestions_produits ADD COLUMN est_menu BOOLEAN DEFAULT FALSE"))
            print("colonne est_menu ajoutée")
        if "ingredients_json" not in cols:
            conn.execute(text("ALTER TABLE suggestions_produits ADD COLUMN ingredients_json JSON"))
            print("colonne ingredients_json ajoutée")

    db = SessionLocal()
    # Les suggestions déjà envoyées dans la section menus_ingredients sont des menus
    n_sugg = db.execute(text("""
        UPDATE suggestions_produits SET est_menu = TRUE
        WHERE section_id = (SELECT id FROM sections WHERE code = 'menus_ingredients')
          AND (est_menu IS NULL OR est_menu = FALSE)
    """)).rowcount
    # Les produits déjà publiés depuis ces suggestions doivent devenir des menus
    n_prod = db.execute(text("""
        UPDATE produits SET est_menu = TRUE
        WHERE id IN (
            SELECT produit_cree_id FROM suggestions_produits
            WHERE produit_cree_id IS NOT NULL
              AND section_id = (SELECT id FROM sections WHERE code = 'menus_ingredients')
        ) AND (est_menu IS NULL OR est_menu = FALSE)
    """)).rowcount
    db.commit()
    print(f"suggestions marquées menu : {n_sugg} · produits réparés : {n_prod}")


if __name__ == "__main__":
    run()
