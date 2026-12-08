from sqlalchemy import inspect, text
from app.core.database import engine


def run():
    with engine.begin() as connexion:
        inspector = inspect(connexion)
        for table in ('produits', 'ingredients', 'commandes_lignes', 'commandes_ingredients'):
            if inspector.has_table(table):
                colonnes = {c['name'] for c in inspector.get_columns(table)}
                if 'prix_achat_fcfa' not in colonnes:
                    connexion.execute(text(f'ALTER TABLE {table} ADD COLUMN prix_achat_fcfa INTEGER'))
                    print(f'+ {table}.prix_achat_fcfa')


if __name__ == '__main__':
    run()
