"""Migration : frais de courses au marche sur les commandes.

- Ajoute commandes.frais_courses_fcfa (INTEGER, defaut 0) — snapshot du frais
  au moment de la commande.
- Cree les parametres configurables depuis l'admin :
    frais_courses_fcfa   = 500  (montant par commande)
    courses_gratuites_nb = 3    (nb de premieres commandes sans ce frais)

Idempotent. Compatible PostgreSQL et SQLite."""
from sqlalchemy import text, inspect
from app.core.database import engine


def run():
    insp = inspect(engine)
    with engine.connect() as c:
        if "frais_courses_fcfa" not in [col["name"] for col in insp.get_columns("commandes")]:
            c.execute(text("ALTER TABLE commandes ADD COLUMN frais_courses_fcfa INTEGER DEFAULT 0"))
            print("[migrate] colonne commandes.frais_courses_fcfa ajoutee")
        else:
            print("[migrate] colonne frais_courses_fcfa deja presente")

        for cle, valeur, desc in (
            ("frais_courses_fcfa", "500", "Frais de courses au marche ajoutes aux frais de livraison par commande"),
            ("courses_gratuites_nb", "3", "Nombre de premieres commandes sans frais de courses par client"),
        ):
            existe = c.execute(text("SELECT cle FROM parametres WHERE cle = :cle"), {"cle": cle}).first()
            if not existe:
                c.execute(text(
                    "INSERT INTO parametres (cle, valeur, type_valeur, description, modifiable_admin)"
                    " VALUES (:cle, :valeur, 'integer', :desc, true)"),
                    {"cle": cle, "valeur": valeur, "desc": desc})
                print(f"[migrate] parametre {cle}={valeur} cree")
        c.commit()


if __name__ == "__main__":
    run()
    print("[migrate] frais de courses : OK")
