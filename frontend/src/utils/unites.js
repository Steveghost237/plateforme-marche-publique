// ── Unités de saisie des ingrédients ─────────────────────────────────────────
// Mesurables : le client ajuste une quantité (sucre en g, huile en L…).
// Unités marché : emballages locaux du marché camerounais (tas, botte, coupelle…).
export const UNITES = [
  // Mesurables — poids
  ['g',  'grammes (g)'],
  ['kg', 'kilogrammes (kg)'],
  // Mesurables — liquides
  ['ml', 'millilitres (ml)'],
  ['cl', 'centilitres (cl)'],
  ['L',  'litres (L)'],
  // Unités du marché
  ['pcs',       'pièces (pcs)'],
  ['unite',     'unité'],
  ['tas',       'tas'],
  ['botte',     'botte'],
  ['sachet',    'sachet'],
  ['bouteille', 'bouteille'],
  ['barquette', 'barquette'],
  ['coupelle',  'coupelle'],
  ['verre',     'verre'],
  ['douzaine',  'douzaine'],
]

// Équivalent poids (kg par unité) — estimation pour les frais de livraison.
export const POIDS_ING = {
  g: 0.001, kg: 1, ml: 0.001, cl: 0.01, L: 1,
  pcs: 0.15, unite: 0.15, tas: 0.5, botte: 0.3, sachet: 0.2,
  bouteille: 1, barquette: 0.25, coupelle: 0.4, verre: 0.25, douzaine: 0.7,
}

// Pluriels français pour l'affichage client (tas est invariable).
const PLURIELS = {
  botte: 'bottes', sachet: 'sachets', bouteille: 'bouteilles',
  barquette: 'barquettes', coupelle: 'coupelles', verre: 'verres',
  douzaine: 'douzaines', pcs: 'pcs',
}

// Libellé d'unité pour l'affichage : « kg », « L » restent tels quels,
// « botte » devient « bottes » si quantité > 1, « unite » s'efface.
export function uniteLabel(unite, qte = 1) {
  if (!unite || unite === 'unite') return ''
  if (qte > 1 && PLURIELS[unite]) return PLURIELS[unite]
  return unite
}
