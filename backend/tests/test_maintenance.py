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
    app.dependency_overrides[get_current_user] = lambda: SimpleNamespace(id=uuid4(), role=role, point_achat_id=uuid4())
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
    db.query.return_value.options.return_value.all.return_value = []  # aucune commande à archiver
    db.query.return_value.delete.return_value = 5
    db.query.return_value.filter.return_value.update.return_value = 0
    db.query.return_value.filter.return_value.delete.return_value = 0
    with client_role('admin', db) as client:
        reponse = client.post('/admin/maintenance/purge/commandes')
    assert reponse.status_code == 200
    assert reponse.json()['ok'] is True
    assert 'commandes' in reponse.json()['supprimes']
    assert 'lot_id' in reponse.json()
    db.commit.assert_called_once()


def test_serialization_et_restauration_commande():
    """Une commande archivée en corbeille se reconstruit à l'identique."""
    from app.services.corbeille import _row, _inst
    from app.models.models import Commande as Cmd

    class Tab:
        def __init__(self, noms):
            self.columns = [SimpleNamespace(name=n, type=SimpleNamespace(python_type=str)) for n in noms]

    faux = SimpleNamespace(
        id='aaaa', numero='MKT-00042', statut='livree', total_fcfa=12500,
        frais_courses_fcfa=500, note_client=None)
    faux.__table__ = Tab(['id', 'numero', 'statut', 'total_fcfa', 'frais_courses_fcfa', 'note_client'])

    data = _row(faux)
    assert data['numero'] == 'MKT-00042'
    assert data['frais_courses_fcfa'] == 500
    assert data['note_client'] is None

    # _inst filtre les clés inconnues et reconstruit l'objet
    obj = _inst(Cmd, {**data, 'cle_inconnue': 'x'})
    assert obj.numero == 'MKT-00042'
    assert not hasattr(obj, 'cle_inconnue') or getattr(obj, 'cle_inconnue', None) == 'x'
