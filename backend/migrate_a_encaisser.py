"""Migration : statut « a_encaisser » pour les paiements espèces existants.

Les commandes espèces confirmées avant l'introduction du statut dédié restaient
« payee » avec paiement « confirme » alors que le cash n'est collecté qu'à la
livraison. Ce script repasse :
  - commandes espèces au statut « payee » -> « a_encaisser »
  - paiements espèces « confirme » non livrés -> « a_encaisser » (confirme_at NULL)

Idempotent. Compatible PostgreSQL et SQLite."""
from sqlalchemy import text
from app.core.database import engine


def run():
    with engine.connect() as c:
        n1 = c.execute(text("""
            UPDATE paiements SET statut = 'a_encaisser', confirme_at = NULL
            WHERE mode IN ('especes', 'cash') AND statut = 'confirme'
              AND commande_id IN (SELECT id FROM commandes WHERE statut != 'livree')
        """)).rowcount
        n2 = c.execute(text("""
            UPDATE commandes SET statut = 'a_encaisser'
            WHERE statut = 'payee'
              AND id IN (SELECT commande_id FROM paiements
                         WHERE mode IN ('especes', 'cash') AND statut = 'a_encaisser')
        """)).rowcount
        c.commit()
        print(f"+ {n1} paiement(s) especes -> a_encaisser, {n2} commande(s) -> a_encaisser")


if __name__ == "__main__":
    run()
