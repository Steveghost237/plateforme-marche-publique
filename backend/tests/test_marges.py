from types import SimpleNamespace
from app.services.marges import cout_proportionnel, bilan_commande, statistiques_benefices
from datetime import datetime, timezone
from app.schemas.schemas import IngredientOut, IngredientStaffOut, ProduitOut, PrixAchatIn
import pytest
from pydantic import ValidationError


def test_cout_proportionnel():
    assert cout_proportionnel(1000, 500, 400) == 800
    assert cout_proportionnel(250, 500, 400) == 200
    assert cout_proportionnel(1, 2, 1) == 1
    assert cout_proportionnel(0, 500, 400) == 0
    assert cout_proportionnel(500, 500, 0) == 0
    assert cout_proportionnel(500, 500, None) is None
    assert cout_proportionnel(500, 0, 400) is None


def test_bilan_quantites_et_reduction():
    ligne = SimpleNamespace(prix_achat_fcfa=800, quantite=2, prix_total=2000)
    commande = SimpleNamespace(lignes=[ligne], sous_total_fcfa=2000, reduction_points=1000)
    bilan = bilan_commande(commande)
    assert bilan['cout_achat_total'] == 1600
    assert bilan['benefice_brut'] == 400
    assert bilan['benefice_apres_reduction'] == -600


def test_cout_inconnu_benefice_zero_sans_bloquer():
    ligne = SimpleNamespace(prix_achat_fcfa=None, quantite=2, prix_total=2000, ingredients_cmd=[])
    commande = SimpleNamespace(lignes=[ligne], sous_total_fcfa=2000, reduction_points=0)
    bilan = bilan_commande(commande)
    assert bilan['benefice_brut'] == 0
    assert bilan['cout_achat_total'] == 2000
    assert not bilan['couts_complets']


def test_menu_ingredient_sans_prix_benefice_zero_partiel():
    connu = SimpleNamespace(ingredient_id='ail', prix_choisi=500, prix_achat_fcfa=400)
    inconnu = SimpleNamespace(ingredient_id='oignon', prix_choisi=300, prix_achat_fcfa=None)
    ligne = SimpleNamespace(prix_achat_fcfa=None, quantite=1, prix_total=2000,
                            ingredients_cmd=[connu, inconnu])
    commande = SimpleNamespace(lignes=[ligne], sous_total_fcfa=2000, reduction_points=0)
    bilan = bilan_commande(commande)
    assert bilan['cout_achat_total'] == 700
    assert bilan['benefice_brut'] == 1300
    assert not bilan['couts_complets']


def test_prix_achat_prive_et_validation():
    assert 'prix_achat_fcfa' not in ProduitOut.model_fields
    assert 'prix_achat_fcfa' not in IngredientOut.model_fields
    assert 'prix_achat_fcfa' in IngredientStaffOut.model_fields
    assert PrixAchatIn(prix_achat_fcfa=0).prix_achat_fcfa == 0
    assert PrixAchatIn().prix_achat_fcfa is None
    with pytest.raises(ValidationError):
        PrixAchatIn(prix_achat_fcfa=-1)
    with pytest.raises(ValidationError):
        PrixAchatIn(prix_achat_fcfa=1.5)


def commande_stats(statut='livree', cout=400, reduction=0, jour=15):
    ingredient = SimpleNamespace(ingredient_id='ail', ingredient=SimpleNamespace(nom='Ail'),
                                 prix_choisi=500, prix_achat_fcfa=cout)
    ligne = SimpleNamespace(produit_id='menu', produit=SimpleNamespace(nom='Menu'),
                            prix_achat_fcfa=cout, quantite=2, prix_total=1000,
                            ingredients_cmd=[ingredient])
    return SimpleNamespace(statut=statut, livree_at=datetime(2026, 6, jour, 12),
                           sous_total_fcfa=1000, reduction_points=reduction, lignes=[ligne])


def test_stats_reconciliation_et_couverture():
    commandes = [commande_stats(reduction=50), commande_stats(cout=None),
                 commande_stats(statut='annulee'), commande_stats(statut='a_encaisser')]
    bilan = statistiques_benefices(commandes, 7, datetime(2026, 6, 15, tzinfo=timezone.utc))
    assert bilan['courant']['benefice'] == 150
    assert bilan['courant']['commandes'] == 2
    assert bilan['courant']['inconnues'] == 1
    assert bilan['courant']['calculees'] == 1
    assert bilan['courant']['ventes'] == 2000
    assert bilan['prevision']['benefice'] == 200
    assert sum(j['benefice'] for j in bilan['serie']) == 150
    assert bilan['produits'][0]['benefice'] == 200
    assert bilan['ingredients'][0]['benefice'] == 200
    assert len(bilan['serie']) == 7
    assert bilan['courant']['taux_marge'] == 7.5


def test_stats_periode_precedente_et_pertes():
    bilan = statistiques_benefices([commande_stats(cout=600), commande_stats(jour=8)],
                                   7, datetime(2026, 6, 15))
    assert bilan['courant']['benefice'] == -200
    assert bilan['precedent']['benefice'] == 200
    assert bilan['variation_pct'] == -200


def test_stats_minuit_cameroun_et_periode_vide():
    commande = commande_stats(jour=14)
    commande.livree_at = datetime(2026, 6, 14, 23, 30)
    bilan = statistiques_benefices([commande], 1, datetime(2026, 6, 15, 0, 30))
    assert bilan['courant']['calculees'] == 1
    vide = statistiques_benefices([], 365, datetime(2026, 6, 15))
    assert vide['courant']['taux_marge'] is None
    assert vide['courant']['moyenne'] is None
    assert all(j['benefice'] == 0 for j in vide['serie'])


def test_commande_sans_lignes_non_calculable():
    commande = commande_stats()
    commande.lignes = []
    assert not bilan_commande(commande)['couts_complets']


@pytest.mark.parametrize('valeur', [None, '', -1, 1.5, 'abc'])
def test_prix_incognito_obligatoire_invalide(valeur):
    from app.api.routes import _valider_prix_achat
    from fastapi import HTTPException
    with pytest.raises(HTTPException) as erreur:
        _valider_prix_achat({'prix_achat_fcfa': valeur}, obligatoire=True)
    assert erreur.value.status_code == 400


def test_prix_incognito_absent_et_existant():
    from app.api.routes import _valider_prix_achat
    from fastapi import HTTPException
    with pytest.raises(HTTPException, match='obligatoire'):
        _valider_prix_achat({}, obligatoire=True)
    _valider_prix_achat({'prix_achat_fcfa': 0}, obligatoire=True)
    _valider_prix_achat({}, SimpleNamespace(prix_achat_fcfa=400), obligatoire=True)
    with pytest.raises(HTTPException):
        _valider_prix_achat({'prix_achat_fcfa': None}, SimpleNamespace(prix_achat_fcfa=400), obligatoire=True)
    _valider_prix_achat({'prix_achat_fcfa': None}, obligatoire=False)


def test_ingredient_reference_vente_obligatoire():
    from app.api.routes import _valider_prix_achat
    from fastapi import HTTPException
    with pytest.raises(HTTPException, match='supérieur'):
        _valider_prix_achat({'prix_achat_fcfa': 400, 'prix_defaut_fcfa': 0}, obligatoire=True, ingredient=True)
    _valider_prix_achat({'prix_achat_fcfa': 400, 'prix_defaut_fcfa': 500}, obligatoire=True, ingredient=True)


def test_creation_produit_refuse_cout_absent_avant_ecriture():
    from app.api.routes import create_produit
    from app.schemas.schemas import ProduitCreateIn
    from fastapi import HTTPException
    from uuid import uuid4
    from unittest.mock import Mock
    db = Mock()
    with pytest.raises(HTTPException, match='obligatoire'):
        create_produit(ProduitCreateIn(section_id=uuid4(), nom='Eau', slug='eau'), db=db)
    db.add.assert_not_called()
    db.commit.assert_not_called()


def test_suggestion_publique_masque_prix_incognito():
    from app.api.routes_extra import _fmt_suggestion
    from app.models.models import SuggestionProduit
    suggestion = SuggestionProduit(nom='Menu', est_menu=True,
        ingredients_json=[{'nom': 'Ail', 'prix_defaut_fcfa': 500, 'prix_achat_fcfa': 400}])
    resultat = _fmt_suggestion(suggestion)
    assert resultat['ingredients'] == [{'nom': 'Ail', 'prix_defaut_fcfa': 500}]
    assert suggestion.ingredients_json[0]['prix_achat_fcfa'] == 400


def test_client_suggere_sans_prix_incognito():
    from app.api.routes_extra import creer_suggestion
    from unittest.mock import Mock
    from uuid import uuid4
    db = Mock()
    db.query.return_value.first.return_value = SimpleNamespace(id=uuid4())
    db.query.return_value.filter.return_value.first.return_value = None
    resultat = creer_suggestion({'nom': 'Menu', 'est_menu': True,
        'ingredients': [{'nom': 'Ail', 'prix_defaut_fcfa': 500}]}, db=db, user=SimpleNamespace(id=uuid4()))
    assert resultat['is_doublon'] is False
    assert db.add.call_args.args[0].ingredients_json == [{'nom': 'Ail', 'prix_defaut_fcfa': 500}]
    db.commit.assert_called_once()


@pytest.mark.parametrize('menu', [False, True])
def test_admin_ne_peut_approuver_sans_prix_incognito(menu):
    from app.api.routes_extra import admin_approuver
    from fastapi import HTTPException
    from unittest.mock import Mock
    from uuid import uuid4
    db = Mock()
    suggestion = SimpleNamespace(statut='en_attente', section_id=uuid4(), nom='Menu',
        prix_suggere_fcfa=500, description='', est_menu=menu, image_url=None,
        ingredients_json=[{'nom': 'Ail', 'prix_defaut_fcfa': 500}])
    db.query.return_value.filter.return_value.first.side_effect = [suggestion, SimpleNamespace(), None]
    with pytest.raises(HTTPException, match='obligatoire'):
        admin_approuver(uuid4(), {}, db=db)
    db.add.assert_not_called()
    db.commit.assert_not_called()
