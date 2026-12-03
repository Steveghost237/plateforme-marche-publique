"""Migration : colonne utilisateurs.otp_derniere_demande (cooldown anti-spam OTP).
Idempotent : n'ajoute la colonne que si absente. Compatible PostgreSQL et SQLite."""
from sqlalchemy import text
from app.core.database import engine


def run():
    is_sqlite = engine.dialect.name == "sqlite"
    with engine.connect() as c:
        if is_sqlite:
            cols = [r[1] for r in c.execute(text("PRAGMA table_info(utilisateurs)"))]
        else:
            result = c.execute(text(
                "SELECT column_name FROM information_schema.columns "
                "WHERE table_name = 'utilisateurs' AND table_schema = 'public'"
            ))
            cols = [r[0] for r in result]

        if "otp_derniere_demande" not in cols:
            c.execute(text("ALTER TABLE utilisateurs ADD COLUMN otp_derniere_demande TIMESTAMP"))
            c.commit()
            print("+ colonne utilisateurs.otp_derniere_demande ajoutee")
        else:
            print("colonne utilisateurs.otp_derniere_demande deja presente")


if __name__ == "__main__":
    run()
