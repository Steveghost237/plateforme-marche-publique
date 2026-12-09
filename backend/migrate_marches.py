"""
migrate_marches.py — Seed des grands marchés de Douala & Yaoundé (points_achat).

Source : Marches_Douala_Yaounde_ComeBuy.docx (grands marchés + marchés actifs).

Idempotent :
- un marché n'est inséré que si le couple (nom normalisé, ville normalisée)
  est absent — jamais de doublon, jamais d'écrasement d'une ligne existante
  (coords affinées à la main dans l'admin sont préservées aux redéploiements).
- rejouable sans risque via start.sh à chaque déploiement.

GPS : coordonnées approximatives pour les marchés principaux (le choix du
marché le plus proche est robuste à ±1 km en zone urbaine dense). Les marchés
secondaires sont sans GPS : ils servent via le repli texte (quartier) et
peuvent être géolocalisés depuis l'admin (Points d'achat).
"""
import unicodedata
import uuid
from app.core.database import SessionLocal
from app.models.models import PointAchat


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", (s or "")).encode("ascii", "ignore").decode()
    return " ".join(s.lower().split())


# (nom, ville, quartier, lat, lon, note)
MARCHES = [
    # ─── DOUALA — marchés principaux ───
    ("Marché Central",        "Douala",  "Bonanjo",              4.0422,  9.6929, "centre-ville"),
    ("Marché Sandaga",        "Douala",  "Akwa",                 4.0511,  9.6979, "alimentaire général"),
    ("Marché Bépanda",        "Douala",  "Bépanda (Omnisport)",  4.0718,  9.7189, "prix populaires"),
    ("Marché Ndokoti",        "Douala",  "Ndokoti",              4.0627,  9.7399, "carrefour stratégique"),
    ("Marché Bonamoussadi",   "Douala",  "Bonamoussadi",         4.0935,  9.7370, "rond-point, croissance forte"),
    ("Marché Bonabéri",       "Douala",  "Bonabéri",             4.0775,  9.6555, "rive ouest du Wouri"),
    # Axe PK (route d'Edéa) — chapelet de marchés
    ("Marché PK8",            "Douala",  "PK8",                  4.0830,  9.7760, "axe Edéa"),
    ("Marché PK11",           "Douala",  "PK11",                 4.0840,  9.8060, "axe Edéa"),
    ("Marché PK14",           "Douala",  "PK14",                 4.0880,  9.8320, "axe Edéa"),
    ("Marché PK17",           "Douala",  "PK17",                 4.0900,  9.8600, "axe Edéa"),
    # Douala — autres marchés actifs (sans GPS : repli texte + géoloc admin)
    ("Marché Congo",          "Douala",  "Deïdo",                None,    None,   "~1 km de Mboppi"),
    ("Marché des Fleurs",     "Douala",  "Deïdo",                None,    None,   "~1 km de Mboppi"),
    ("Marché Nkoulouloun",    "Douala",  "Nkoulouloun",          None,    None,   None),
    ("Marché Lagos",          "Douala",  "Lagos",                None,    None,   None),
    ("Marché Youpwè",         "Douala",  "Bonabéri",             None,    None,   "poisson"),
    ("Marché Yassa",          "Douala",  "Yassa",                None,    None,   None),
    ("Marché Japoma",         "Douala",  "Japoma",               None,    None,   None),
    ("Marché Camp-Yabassi",   "Douala",  "Camp-Yabassi",         None,    None,   None),

    # ─── YAOUNDÉ — marchés principaux ───
    ("Marché Mvog-Mbi",       "Yaoundé", "Mvog-Mbi",             3.8644, 11.4957, "quartier commerçant dense"),
    ("Marché Ekounou",        "Yaoundé", "Ekounou",              3.8233, 11.5317, "sud-est de la ville"),
    ("Marché Etoudi",         "Yaoundé", "Etoudi",               3.9045, 11.5220, "nord de la ville"),
    ("Marché Emana",          "Yaoundé", "Emana",                3.8960, 11.5025, "axe Nsam"),
    ("Marché Odza",           "Yaoundé", "Odza",                 3.7920, 11.5390, "sortie sud, route de Mbankomo"),
    ("Marché Mendong",        "Yaoundé", "Mendong — Simbock",    3.8320, 11.4680, "extrême sud-ouest"),
    # Yaoundé — autres marchés actifs
    ("Marché du Lac",         "Yaoundé", "Melen",                None,    None,   "dessert Melen, Etoug-Ebe, Biyem-Assi"),
    ("Marché Nkolndongo",     "Yaoundé", "Nkolndongo",           None,    None,   "dessert Mvog-Ada"),
    ("Marché Mimboman",       "Yaoundé", "Mimboman",             None,    None,   None),
    ("Marché Camp-SIC",       "Yaoundé", "Mvog-Ada",             None,    None,   None),
    ("Marché Nsam",           "Yaoundé", "Nsam",                 None,    None,   None),
    ("Marché Elig-Edzoa",     "Yaoundé", "Elig-Edzoa",           None,    None,   None),
    ("Rond-point Express",    "Yaoundé", "Bastos",               None,    None,   "point de collecte informel"),
]


def run():
    db = SessionLocal()
    try:
        existants = {(norm(p.nom), norm(p.ville)) for p in db.query(PointAchat).all()}
        crees, sautes = 0, 0
        for nom, ville, quartier, lat, lon, note in MARCHES:
            key = (norm(nom), norm(ville))
            if key in existants:
                sautes += 1
                continue
            db.add(PointAchat(
                id=uuid.uuid4(), nom=nom, ville=ville, quartier=quartier,
                adresse=note, latitude=lat, longitude=lon, actif=True,
            ))
            existants.add(key)
            crees += 1
            print(f"[SEED] marché: {nom} ({ville} — {quartier})")
        db.commit()
        print(f"[DONE] marchés: {crees} créé(s), {sautes} déjà présent(s)")
    finally:
        db.close()


if __name__ == "__main__":
    run()
