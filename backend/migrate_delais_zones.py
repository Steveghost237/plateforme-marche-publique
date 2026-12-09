"""Migration : ajoute les colonnes delai_min/delai_max a zones_livraison si
absentes, puis aligne les delais affiches sur la promesse uniforme
1h - 1h30 (60-90 min). Idempotent. Compatible PostgreSQL et SQLite."""
from sqlalchemy import text, inspect
from app.core.database import engine


def run():
    insp = inspect(engine)
    with engine.connect() as c:
        cols = [col["name"] for col in insp.get_columns("zones_livraison")]
        for col in ("delai_min", "delai_max"):
            if col not in cols:
                c.execute(text(f"ALTER TABLE zones_livraison ADD COLUMN {col} INTEGER"))
                print(f"[migrate] colonne zones_livraison.{col} ajoutee")

        r = c.execute(text(
            "UPDATE zones_livraison SET delai_min = 60, delai_max = 90"
            " WHERE delai_min <> 60 OR delai_max <> 90 OR delai_min IS NULL OR delai_max IS NULL"))
        c.commit()
        print(f"[migrate] {r.rowcount} zone(s) alignee(s) sur 60-90 min")


if __name__ == "__main__":
    run()
