from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.api import routes
from app.core.database import get_db
from app.core.security import get_current_user
from app.models.models import Commande, CommandeLigne, CommandeIngredient


def client_role(role, db):
    app = FastAPI()
    app.include_router(routes.admin_router)
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(role=role, point_achat_id=uuid4())
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


@pytest.mark.parametrize('role', ['agent', 'client', 'livreur'])
def test_statistiques_benefices_interdites_aux_non_admins(role):
    db = Mock()
    with client_role(role, db) as client:
        reponse = client.get('/admin/stats/benefices')
    assert reponse.status_code == 403
    db.query.assert_not_called()


@pytest.mark.parametrize('role', ['admin', 'super_admin'])
def test_statistiques_benefices_autorisees_aux_admins(role):
    db = Mock()
    db.query.return_value.filter.return_value.options.return_value.all.return_value = []
    with client_role(role, db) as client:
        reponse = client.get('/admin/stats/benefices?jours=7')
    assert reponse.status_code == 200
    assert len(reponse.json()['serie']) == 7
    assert 'benefice' in reponse.json()['courant']


@pytest.mark.parametrize('role', ['admin', 'super_admin', 'agent'])
def test_detail_commande_garde_couts_mais_restreint_benefices(role, monkeypatch):
    commande = Commande(id=uuid4(), numero='TEST', statut='assignee', sous_total_fcfa=1000,
                        total_fcfa=2000, frais_livraison=1000, reduction_points=0)
    ligne = CommandeLigne(id=uuid4(), prix_unitaire=500, prix_total=1000, quantite=2,
                          prix_achat_fcfa=400)
    ligne.ingredients_cmd = [CommandeIngredient(prix_choisi=500, prix_achat_fcfa=400, quantite=1)]
    commande.lignes = [ligne]
    db = Mock()
    requete = db.query.return_value
    requete.filter.return_value = requete
    requete.options.return_value = requete
    requete.first.return_value = commande
    monkeypatch.setattr(routes, '_avantage_info', lambda *_: None)
    with client_role(role, db) as client:
        reponse = client.get(f'/admin/commandes/{commande.id}')
    assert reponse.status_code == 200
    detail = reponse.json()
    assert detail['lignes'][0]['prix_achat_fcfa'] == 400
    assert detail['lignes'][0]['cout_achat_total'] == 800
    assert detail['lignes'][0]['ingredients'][0]['prix_achat_fcfa'] == 400
    if role == 'agent':
        assert 'rentabilite' not in detail
        assert 'benefice' not in detail['lignes'][0]
        assert 'benefice_total' not in detail['lignes'][0]['ingredients'][0]
    else:
        assert detail['rentabilite']['benefice_brut'] == 200
        assert detail['lignes'][0]['benefice'] == 200
        assert detail['lignes'][0]['ingredients'][0]['benefice_total'] == 200
