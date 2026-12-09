from datetime import datetime
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import HTTPException
from app.api.routes import marquer_commande_prete
from app.models.models import Commande, Livreur, Utilisateur


def contexte(statut, affectee=False, prete_at=None):
    livreur = SimpleNamespace(id=uuid4(), utilisateur_id=uuid4())
    commande = SimpleNamespace(id=uuid4(), numero='TEST-1', statut=statut, prete_at=prete_at,
        preparee_par_id=None, point_achat=None, client_id=uuid4(),
        livreur_id=livreur.id if affectee else None)
    user = SimpleNamespace(id=uuid4(), role='admin', nom_complet='Admin')
    db = Mock()
    requetes = {modele: Mock() for modele in (Commande, Livreur, Utilisateur)}
    db.query.side_effect = lambda modele: requetes[modele]
    requetes[Commande].filter.return_value.first.return_value = commande
    requetes[Livreur].filter.return_value.all.return_value = [livreur]
    requetes[Livreur].join.return_value.filter.return_value.all.return_value = []
    requetes[Utilisateur].filter.return_value.all.return_value = []
    return commande, livreur, user, db, requetes


@pytest.mark.parametrize('statut', ['assignee', 'en_cours_marche'])
def test_preparation_apres_acceptation_conserve_course(statut):
    commande, livreur, user, db, requetes = contexte(statut, affectee=True)
    resultat = marquer_commande_prete(commande.id, db=db, user=user)
    assert commande.statut == statut
    assert commande.livreur_id == livreur.id
    assert commande.prete_at is not None
    assert commande.preparee_par_id == user.id
    assert resultat['livreurs_alertes'] == 1
    destinataires = [appel.args[0].destinataire_id for appel in db.add.call_args_list]
    assert livreur.utilisateur_id in destinataires
    requetes[Livreur].join.assert_not_called()
    db.commit.assert_called_once()


@pytest.mark.parametrize('statut', ['payee', 'a_encaisser'])
def test_preparation_avant_acceptation(statut):
    commande, _, user, db, _ = contexte(statut)
    marquer_commande_prete(commande.id, db=db, user=user)
    assert commande.statut == 'prete'
    assert commande.prete_at is not None
    assert commande.livreur_id is None


def test_preparation_deja_terminee_pas_de_double_notification():
    maintenant = datetime.utcnow()
    commande, _, user, db, _ = contexte('assignee', affectee=True, prete_at=maintenant)
    marquer_commande_prete(commande.id, db=db, user=user)
    assert commande.prete_at == maintenant
    assert commande.statut == 'assignee'
    db.add.assert_not_called()
    db.commit.assert_not_called()


@pytest.mark.parametrize('statut', ['en_livraison', 'livree', 'annulee', 'en_attente_paiement'])
def test_preparation_refusee_apres_depart_ou_non_confirmee(statut):
    commande, _, user, db, _ = contexte(statut, affectee=True)
    with pytest.raises(HTTPException) as erreur:
        marquer_commande_prete(commande.id, db=db, user=user)
    assert erreur.value.status_code == 409
    assert commande.statut == statut
    db.commit.assert_not_called()
