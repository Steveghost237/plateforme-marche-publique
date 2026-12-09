"""Tests des frais de courses au marché (revenu ComeBuy, distinct des frais de livraison)."""
from types import SimpleNamespace
from unittest.mock import Mock
from uuid import uuid4

import pytest
from app.api.routes_extra import frais_courses_pour
from app.models.models import Commande, Parametre


def db_mock(montant="500", nb_gratuites="3", n_commandes=0):
    """db mockée : param_int lit Parametre (dans l'ordre des appels :
    frais_courses_fcfa puis courses_gratuites_nb), Commande → count()."""
    db = Mock()
    q_param = Mock()
    q_param.filter.return_value.first.side_effect = [
        SimpleNamespace(valeur=montant), SimpleNamespace(valeur=nb_gratuites)]
    q_cmd = Mock()
    q_cmd.filter.return_value.count.return_value = n_commandes
    db.query.side_effect = lambda modele: q_param if modele is Parametre else q_cmd
    return db


def test_client_anonyme_recupere_montant_et_compteur():
    assert frais_courses_pour(db_mock(), None) == (500, 3)


def test_parametres_absents_valeurs_par_defaut():
    db = Mock()
    q = Mock()
    q.filter.return_value.first.return_value = None          # pas de Parametre
    q.filter.return_value.count.return_value = 0
    db.query.return_value = q
    assert frais_courses_pour(db, uuid4()) == (0, 3)


@pytest.mark.parametrize("n,attendu_montant,attendu_restantes", [
    (0, 0, 3),      # 1re course : gratuite
    (1, 0, 2),      # 2e : gratuite
    (2, 0, 1),      # 3e : gratuite
    (3, 500, 0),    # 4e : payante
    (10, 500, 0),
])
def test_gratuite_sur_les_premieres_commandes(n, attendu_montant, attendu_restantes):
    montant, restantes = frais_courses_pour(db_mock(n_commandes=n), uuid4())
    assert montant == attendu_montant
    assert restantes == attendu_restantes


def test_montant_configurable():
    montant, _ = frais_courses_pour(db_mock(montant="750", n_commandes=5), uuid4())
    assert montant == 750


def test_nb_gratuites_configurable():
    montant, restantes = frais_courses_pour(db_mock(nb_gratuites="1", n_commandes=1), uuid4())
    assert (montant, restantes) == (500, 0)
