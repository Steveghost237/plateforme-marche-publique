"""Migration : table archives_purge (corbeille des purges Maintenance).
Idempotent — compatible PostgreSQL et SQLite."""
from app.core.database import engine, Base
from app.models.models import ArchivePurge  # noqa: F401 (enregistre la table)


def run():
    Base.metadata.create_all(engine, tables=[ArchivePurge.__table__])
    print("[migrate] table archives_purge OK")


if __name__ == "__main__":
    run()
