"""Migration : table alertes_stock (inscriptions « Me prévenir »).
Idempotent — compatible PostgreSQL et SQLite."""
from app.core.database import engine, Base
from app.models.models import AlerteStock  # noqa: F401 (enregistre la table)


def run():
    Base.metadata.create_all(engine, tables=[AlerteStock.__table__])
    print("[migrate] table alertes_stock OK")


if __name__ == "__main__":
    run()
