from decimal import Decimal, ROUND_HALF_UP
from datetime import datetime, timedelta, timezone


def cout_proportionnel(prix_choisi, prix_defaut, prix_achat):
    if prix_achat is None:
        return None
    if prix_choisi == 0 or prix_achat == 0:
        return 0
    if not prix_defaut or prix_defaut <= 0:
        return None
    return int((Decimal(prix_choisi) * Decimal(prix_achat) / Decimal(prix_defaut))
               .quantize(Decimal('1'), rounding=ROUND_HALF_UP))


def cout_ligne_effectif(ligne):
    """Coût total de la ligne. Prix incognito manquant -> coût = prix de vente
    (bénéfice 0), sans bloquer les totaux. Retourne (cout_total, complet)."""
    ingredients = getattr(ligne, 'ingredients_cmd', None) or []
    if ligne.prix_achat_fcfa is not None:
        return (ligne.prix_achat_fcfa * ligne.quantite,
                all(i.prix_achat_fcfa is not None for i in ingredients))
    if ingredients:
        cout_unitaire = sum(i.prix_achat_fcfa if i.prix_achat_fcfa is not None else (i.prix_choisi or 0)
                            for i in ingredients)
        return cout_unitaire * ligne.quantite, False
    return ligne.prix_total, False


def cout_ingredient_effectif(ingredient, quantite):
    """Coût total d'un ingrédient commandé ; prix incognito manquant -> prix_choisi (bénéfice 0)."""
    unitaire = ingredient.prix_achat_fcfa if ingredient.prix_achat_fcfa is not None else (ingredient.prix_choisi or 0)
    return unitaire * quantite


def bilan_commande(commande):
    couts, complet = 0, bool(commande.lignes)
    for ligne in commande.lignes:
        cout_ligne, complet_ligne = cout_ligne_effectif(ligne)
        couts += cout_ligne
        complet = complet and complet_ligne
    if not commande.lignes:
        couts = commande.sous_total_fcfa
    brut = commande.sous_total_fcfa - couts
    return {
        'couts_complets': complet,
        'cout_achat_total': couts,
        'benefice_brut': brut,
        'benefice_apres_reduction': brut - (commande.reduction_points or 0),
    }


def statistiques_benefices(commandes, jours=30, maintenant=None):
    maintenant = maintenant or datetime.now(timezone.utc)
    cameroun = timezone(timedelta(hours=1))

    def date_locale(valeur):
        if valeur.tzinfo is None:
            valeur = valeur.replace(tzinfo=timezone.utc)
        return valeur.astimezone(cameroun).date()

    fin = date_locale(maintenant)
    debut = fin - timedelta(days=jours - 1)
    precedent = debut - timedelta(days=jours)

    def nouveau():
        return dict(commandes=0, calculees=0, inconnues=0, ventes=0, couts=0, reductions=0, brut=0, benefice=0)

    courant, avant, prevision = nouveau(), nouveau(), nouveau()
    serie = {}
    for i in range(jours):
        jour = debut + timedelta(days=i)
        cle = jour.strftime('%Y-%m') if jours > 90 else jour.isoformat()
        serie.setdefault(cle, nouveau())
    produits, ingredients = {}, {}

    def ajouter(total, commande, bilan):
        total['commandes'] += 1
        if bilan['couts_complets']:
            total['calculees'] += 1
        else:
            total['inconnues'] += 1
        total['ventes'] += commande.sous_total_fcfa
        total['couts'] += bilan['cout_achat_total']
        total['reductions'] += commande.reduction_points or 0
        total['brut'] += bilan['benefice_brut']
        total['benefice'] += bilan['benefice_apres_reduction']

    def classer(table, identifiant, nom, vente, cout, quantite):
        item = table.setdefault(str(identifiant), dict(nom=nom, ventes=0, couts=0, benefice=0, quantite=0))
        item['ventes'] += vente
        item['couts'] += cout
        item['benefice'] += vente - cout
        item['quantite'] += quantite

    for commande in commandes:
        if commande.statut != 'livree':
            if commande.statut in ('payee', 'a_encaisser', 'prete', 'assignee', 'en_cours_marche', 'en_livraison'):
                ajouter(prevision, commande, bilan_commande(commande))
            continue
        if not commande.livree_at:
            continue
        jour = date_locale(commande.livree_at)
        if jour < precedent or jour > fin:
            continue
        bilan = bilan_commande(commande)
        if jour < debut:
            ajouter(avant, commande, bilan)
            continue
        ajouter(courant, commande, bilan)
        cle = jour.strftime('%Y-%m') if jours > 90 else jour.isoformat()
        ajouter(serie[cle], commande, bilan)
        for ligne in commande.lignes:
            classer(produits, ligne.produit_id, ligne.produit.nom if ligne.produit else 'Produit',
                    ligne.prix_total, cout_ligne_effectif(ligne)[0], ligne.quantite)
            for ing in ligne.ingredients_cmd:
                classer(ingredients, ing.ingredient_id, ing.ingredient.nom if ing.ingredient else 'Ingrédient',
                        ing.prix_choisi * ligne.quantite, cout_ingredient_effectif(ing, ligne.quantite), ligne.quantite)
    courant['taux_marge'] = round(courant['benefice'] / courant['ventes'] * 100, 2) if courant['ventes'] else None
    courant['moyenne'] = round(courant['benefice'] / courant['commandes']) if courant['commandes'] else None
    variation = courant['benefice'] - avant['benefice']
    return dict(
        debut=debut.isoformat(), fin=fin.isoformat(), jours=jours,
        courant=courant, precedent=avant, prevision=prevision,
        variation=variation,
        variation_pct=round(variation / abs(avant['benefice']) * 100, 1) if avant['benefice'] else None,
        serie=[dict(date=cle, **valeur) for cle, valeur in serie.items()],
        produits=sorted(produits.values(), key=lambda p: p['benefice'], reverse=True),
        ingredients=sorted(ingredients.values(), key=lambda p: p['benefice'], reverse=True),
    )
