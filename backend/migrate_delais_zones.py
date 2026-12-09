"""Migration : aligne les delais affiches des zones de livraison sur la
promesse uniforme 1h - 1h30 (60-90 min). Idempotent."""
from sqlalchemy import text
from app.core.database import engine


def run():
    with engine.connect() as c:
        r = c.execute(text(
            "UPDATE zones_livraison SET delai_min = 60, delai_max = 90"
            " WHERE delai_min <> 60 OR delai_max <> 90 OR delai_min IS NULL OR delai_max IS NULL"))
        c.commit()
        print(f"[migrate] {r.rowcount} zone(s) alignee(s) sur 60-90 min")


if __name__ == "__main__":
    run()
