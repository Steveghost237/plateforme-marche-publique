export function erreurPrixAchat(valeurs, ingredient = false) {
  const prix = valeurs.prix_achat_fcfa
  const nom = valeurs.nom?.trim() || (ingredient ? 'cet ingrédient' : 'ce produit')
  if (prix == null || String(prix).trim() === '') return `Le prix incognito est obligatoire pour « ${nom} ».`
  if (!Number.isInteger(Number(prix)) || Number(prix) < 0) return 'Le prix incognito doit être un entier positif ou nul.'
  if (ingredient && Number(prix) > 0 && !(Number(valeurs.prix_defaut_fcfa) > 0)) {
    return `Le prix de vente par défaut de « ${nom} » doit être supérieur à 0 pour calculer son coût proportionnel.`
  }
  return ''
}
