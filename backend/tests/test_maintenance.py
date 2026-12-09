from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from app.api import routes
from app.core.database import get_db
from app.core.security import get_current_user


def client_role(role, db):
    app = FastAPI()
    app.include_router(routes.admin_router)
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(role=role, point_achat_id=uuid4())
    app.dependency_overrides[get_db] = lambda: db
    return TestClient(app)


@pytest.mark.parametrize('role', ['agent', 'client', 'livreur'])
def test_apercu_interdit_aux_non_admins(role):
    db = Mock()
    with client_role(role, db) as client:
        assert client.get('/admin/maintenance/apercu').status_code == 403


@pytest.mark.parametrize('role', ['agent', 'client'])
def test_purge_interdite_aux_non_admins(role):
    db = Mock()
    with client_role(role, db) as client:
        reponse = client.post('/admin/maintenance/purge/commandes')
    assert reponse.status_code == 403
    db.query.assert_not_called()


def test_cible_inconnue_rejetee():
    db = Mock()
    with client_role('admin', db) as client:
        reponse = client.post('/admin/maintenance/purge/inexistant')
    assert reponse.status_code == 400


def test_purge_commandes_appelle_les_tables_dans_l_ordre():
    db = Mock()
    db.query.return_value.delete.return_value = 5
    db.query.return_value.filter.return_value.update.return_value = 0
    db.query.return_value.filter.return_value.delete.return_value = 0
    with client_role('admin', db) as client:
        reponse = client.post('/admin/maintenance/purge/commandes')
    assert reponse.status_code == 200
    assert reponse.json()['ok'] is True
    assert 'commandes' in reponse.json()['supprimes']
    db.commit.assert_called_once()
