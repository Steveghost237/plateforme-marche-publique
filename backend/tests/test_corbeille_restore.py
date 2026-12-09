"""Restauration corbeille sur SQLite avec clés étrangères activées —
reproduit le comportement strict de PostgreSQL (FK réellement vérifiées),
là où le SQLite par défaut laissait passer les violations."""
import uuid
from datetime import datetime

import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.core.database import Base
from app.models.models import (
    Utilisateur, Adresse, Section, Produit, Livreur, Commande, CommandeLigne,
    Paiement, FideliteCompte, FideliteTransaction, Notification, ArchivePurge,
)
from app.services.corbeille import archiver_client, archiver_commande
from app.api.routes import _restaurer_lot


@pytest.fixture()
def db():
    engine = create_engine("sqlite:///:memory:")

    @event.listens_for(engine, "connect")
    def _fk_on(conn, _):
        conn.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(engine)
    s = sessionmaker(bind=engine)()
    yield s
    s.close()


def _base_fixtures(db):
    sec = Section(id=uuid.uuid4(), code="fruits", nom="Fruits", ordre=1)
    prod = Produit(id=uuid.uuid4(), section_id=sec.id, nom="Mangue", slug="mangue",
                   prix_base_fcfa=500)
    cli = Utilisateur(id=uuid.uuid4(), telephone="+237600000001", nom_complet="Cliente",
                      role="client", statut="actif", mot_de_passe_hash="x")
    adr = Adresse(id=uuid.uuid4(), utilisateur_id=cli.id, ville="Yaoundé",
                  quartier="Mokolo")
    liv_u = Utilisateur(id=uuid.uuid4(), telephone="+237699999999",
                        nom_complet="Liv", role="livreur", statut="actif",
                        mot_de_passe_hash="x")
    liv = Livreur(id=uuid.uuid4(), utilisateur_id=liv_u.id, statut="hors_ligne")
    cmd = Commande(id=uuid.uuid4(), numero="MKT-TEST1", client_id=cli.id,
                   statut="livree", sous_total_fcfa=1000, total_fcfa=2500,
                   adresse_id=adr.id, livreur_id=liv.id, payee_at=datetime.utcnow())
    lig = CommandeLigne(id=uuid.uuid4(), commande_id=cmd.id, produit_id=prod.id,
                      section_id=sec.id, quantite=2, prix_unitaire=500,
                      prix_total=1000)
    pai = Paiement(id=uuid.uuid4(), commande_id=cmd.id, mode="momo",
                   montant_fcfa=2500, statut="confirme")
    fic = FideliteCompte(id=uuid.uuid4(), utilisateur_id=cli.id,
                         points_actuels=5, points_totaux=5)
    trx = FideliteTransaction(id=uuid.uuid4(), compte_id=fic.id, type="gain",
                              points=5, solde_apres=5, commande_id=cmd.id)
    notif = Notification(id=uuid.uuid4(), destinataire_id=cli.id,
                         type="commande", titre="Livrée")
    db.add_all([sec, prod, cli, adr, liv_u, liv, cmd, lig, pai, fic, trx, notif])
    db.commit()
    return dict(sec=sec, prod=prod, cli=cli, adr=adr, liv=liv, liv_u=liv_u, cmd=cmd,
                lig=lig, pai=pai, fic=fic, trx=trx, notif=notif)


def _supprimer_graph(db, f):
    """Simule la purge : archive puis suppression physique."""
    lot = uuid.uuid4()
    a_cmd = archiver_commande(db, f["cmd"], lot, None)
    a_cli = archiver_client(db, f["cli"], lot, None)
    db.add_all([a_cmd, a_cli])
    for obj in [f["trx"], f["fic"], f["notif"], f["pai"], f["lig"], f["cmd"],
                f["adr"], f["cli"]]:
        db.delete(obj)
    db.commit()
    return lot


def test_restauration_lot_preserve_le_lien_fidelite(db):
    """Le bug prod : la transaction fidélité référence la commande du même
    lot — elle doit être restaurée APRÈS la commande, avec son lien intact."""
    f = _base_fixtures(db)
    lot = _supprimer_graph(db, f)
    assert db.query(Commande).count() == 0

    archives = db.query(ArchivePurge).filter(ArchivePurge.lot_id == lot).all()
    restaurees, erreurs = _restaurer_lot(db, archives)

    assert erreurs == []
    assert db.query(Commande).count() == 1
    assert db.query(Utilisateur).filter(Utilisateur.id == f["cli"].id).count() == 1
    trx = db.query(FideliteTransaction).one()
    assert trx.commande_id == f["cmd"].id  # lien préservé, pas NULLifié


def test_restauration_commande_sans_livreur(db):
    """Livreur supprimé entre-temps : la commande se restaure avec
    livreur_id NULL, son évaluation serait simplement sautée — pas de 500."""
    f = _base_fixtures(db)
    lot = _supprimer_graph(db, f)
    db.delete(f["liv"]); db.delete(f["liv_u"]); db.commit()

    archives = db.query(ArchivePurge).filter(ArchivePurge.lot_id == lot).all()
    restaurees, erreurs = _restaurer_lot(db, archives)

    assert erreurs == []
    cmd = db.query(Commande).one()
    assert cmd.livreur_id is None


def test_restauration_client_telephone_pris(db):
    """Un nouveau compte a pris le téléphone → erreur claire, pas de crash."""
    f = _base_fixtures(db)
    lot = _supprimer_graph(db, f)
    autre = Utilisateur(id=uuid.uuid4(), telephone="+237600000001",
                        nom_complet="Doublon", role="client", statut="actif",
                        mot_de_passe_hash="x")
    db.add(autre); db.commit()

    archives = db.query(ArchivePurge).filter(ArchivePurge.lot_id == lot).all()
    restaurees, erreurs = _restaurer_lot(db, archives)

    # Échecs propres et explicites — aucun crash, aucun état corrompu
    assert any("téléphone" in e["detail"] for e in erreurs)
    assert any("client" in e["detail"] for e in erreurs)
    clients = db.query(Utilisateur).filter(Utilisateur.role == "client").count()
    assert clients == 1  # seul le doublon — pas de fusion
