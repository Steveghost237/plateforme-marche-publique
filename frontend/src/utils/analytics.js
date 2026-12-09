// Suivi Google Analytics 4 via le dataLayer Google Tag Manager.
// GTM-T36BPGWX charge GA4 (G-B15W0DZ6E5) ; on pousse ici les événements
// standard GA4 e-commerce (devise XAF = FCFA). No-op si GTM absent.

function dl() {
  window.dataLayer = window.dataLayer || []
  return window.dataLayer
}

export function trackPageView(path, title) {
  dl().push({ event: 'page_view', page_path: path, page_title: title || document.title })
}

function item(l) {
  const p = l.produit || l
  return {
    item_id:   p.slug || String(p.id || ''),
    item_name: p.nom || l.note || 'Article',
    price:     Number(l.prixUnit ?? p.prix_base_fcfa ?? 0),
    quantity:  Number(l.quantite || 1),
  }
}

function items(lignes) {
  return (lignes || []).map(item)
}

function value(lignes) {
  return (lignes || []).reduce((a, l) => a + Number(l.prixUnit || 0) * Number(l.quantite || 1), 0)
}

export function trackViewItem(produit, prix) {
  dl().push({ event: 'view_item', currency: 'XAF', value: Number(prix ?? produit?.prix_base_fcfa ?? 0), items: [item(produit)] })
}

export function trackAddToCart(produit, quantite, prixUnit) {
  dl().push({ event: 'add_to_cart', currency: 'XAF', value: Number(prixUnit || 0) * Number(quantite || 1), items: [item({ produit, quantite, prixUnit })] })
}

export function trackBeginCheckout(lignes, total) {
  dl().push({ event: 'begin_checkout', currency: 'XAF', value: Number(total ?? value(lignes)), items: items(lignes) })
}

export function trackPurchase(commandeId, lignes, total) {
  dl().push({ event: 'purchase', transaction_id: String(commandeId), currency: 'XAF', value: Number(total ?? value(lignes)), items: items(lignes) })
}
