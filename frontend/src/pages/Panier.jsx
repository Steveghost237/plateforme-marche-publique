import { useState, useEffect, useCallback } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ShoppingCart, Trash2, Plus, Minus, ArrowRight, MapPin, Clock, CreditCard, Check, Heart, ChevronRight, Star, Weight, RefreshCw, Zap } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { apiErr, getImageUrl } from '../utils/api'
import { trackBeginCheckout } from '../utils/analytics'
import { usePanier, useAuth } from '../store'
import { useT } from '../store/langStore'
import SafeImg from '../components/common/SafeImg'
import BoutonGPS from '../components/common/BoutonGPS'
import PaiementIntegre from '../components/PaiementIntegre'
import { POIDS_ING } from '../utils/unites'

const SECTION_ICONS = {
  menus_ingredients: '🥘', fruits: '🍊', boissons: '🥤', boulangerie: '🍞', epices: '🌶️',
  epicerie: '🛒', entretien: '🧹', cosmetique: '🧴', ma_liste: '📝'
}

// ── PANIER ────────────────────────────────────────────────────
export function Panier() {
  const t = useT()
  const { isAuth } = useAuth()
  const navigate = useNavigate()
  const { lignes, setQty, remove, toggleSelect, setAllSelected } = usePanier(s => ({
    lignes: s.lignes, setQty: s.setQty, remove: s.remove,
    toggleSelect: s.toggleSelect, setAllSelected: s.setAllSelected
  }))

  // Le client choisit quels articles commander — les décochés restent au panier
  const selectionnes = lignes.filter(l => l.selected !== false)
  const toutCoche    = lignes.length > 0 && selectionnes.length === lignes.length

  const PRODUIT_TEST = '88a2bd29-d234-4ec8-a35b-6470be95d328'
  const sousTotal = selectionnes.reduce((a, l) => a + l.prixUnit * l.quantite, 0)

  // Poids du panier (même formule que le checkout)
  // POIDS_ING importé depuis ../utils/unites
  const poidsKg = Math.round(selectionnes.reduce((a, l) => {
    if (l.ingredients?.length > 0) {
      const p = l.ingredients.reduce((x, i) => x + (parseFloat(i.quantite) || 0) * (POIDS_ING[i.unite] ?? 0.15), 0)
      return a + p * l.quantite
    }
    return a + l.quantite * (parseFloat(l.produit?.poids_kg) || 0.5)
  }, 0) * 10) / 10

  // Estimation livraison depuis l'adresse par défaut (ou 1ère) du client
  const [fraisInfo, setFraisInfo] = useState(null)
  useEffect(() => {
    if (!isAuth || selectionnes.length === 0) { setFraisInfo(null); return }
    let annule = false
    api.get('/adresses/').then(async r => {
      const list = r.data || []
      const def = list.find(a => a.est_par_defaut) || list[0]
      if (!def || annule) return
      try {
        const { data } = await api.post('/zones-livraison/calcul', { adresse_id: def.id, poids_kg: poidsKg })
        if (!annule) setFraisInfo(data)
      } catch { /* garde le tarif par défaut */ }
    }).catch(() => {})
    return () => { annule = true }
  }, [isAuth, poidsKg, selectionnes.length])

  const fraisLiv  = selectionnes.length > 0 && selectionnes.every(l => l.produit.id === PRODUIT_TEST)
    ? 0 : Math.max(1000, fraisInfo ? (fraisInfo.frais_total ?? fraisInfo.frais_fcfa ?? 1000) : 1000)
  const fraisCourses = fraisLiv === 0 ? 0 : (fraisInfo?.frais_courses_fcfa ?? 500)
  const total     = sousTotal + fraisLiv + fraisCourses
  const points    = Math.floor(total / 500)

  // Grouper par section
  const grouped = lignes.reduce((acc, l) => {
    const sec = l.produit.section?.code || 'autres'
    if (!acc[sec]) acc[sec] = { label: l.produit.section?.nom || 'Autres', lignes: [] }
    acc[sec].lignes.push(l)
    return acc
  }, {})

  // Enregistre le panier courant comme liste favorite réutilisable
  const [favModal, setFavModal] = useState(false)
  const [favNom, setFavNom]     = useState('Ma liste')
  const [favSaving, setFavSaving] = useState(false)

  const ouvrirListe = () => {
    if (!isAuth) { toast.error('Connectez-vous pour enregistrer une liste'); return }
    if (lignes.length === 0) { toast.error('Votre panier est vide'); return }
    setFavNom('Ma liste'); setFavModal(true)
  }
  const enregistrerListe = async () => {
    const nom = favNom.trim()
    if (!nom) { toast.error('Donnez un nom à la liste'); return }
    setFavSaving(true)
    try {
      const { data: liste } = await api.post('/favoris/', { nom })
      // dédoublonne produit + config + note (les articles perso partagent le même produit_id, la note les distingue)
      const produits = [...new Map(lignes.map(l => [`${l.produit.id}|${JSON.stringify(l.ingredients || [])}|${l.note || ''}`, l])).values()]
      await Promise.all(produits.map(l =>
        api.post(`/favoris/${liste.id}/produits`, {
          produit_id: l.produit.id, quantite: l.quantite,
          configuration: { ingredients: l.ingredients || [], prix_unitaire: l.prixUnit, note: l.note || null, custom: !!l.custom },
        })
      ))
      setFavModal(false)
      toast.success(`Liste « ${nom} » enregistrée (${produits.length} produit${produits.length > 1 ? 's' : ''})`)
    } catch (e) {
      toast.error(apiErr(e, "Impossible d'enregistrer la liste"))
    } finally { setFavSaving(false) }
  }

  if (lignes.length === 0) return (
    <div className="min-h-screen bg-[#F5EFE6] flex flex-col items-center justify-center gap-5 px-6">
      <div className="w-24 h-24 bg-white rounded-full flex items-center justify-center shadow-sm">
        <ShoppingCart size={40} className="text-gray-200"/>
      </div>
      <h2 className="font-serif text-[#0D2137] text-2xl font-bold">{t('cart_empty')}</h2>
      <p className="text-gray-400 text-sm text-center">{t('cart_empty_cta')}</p>
      <Link to="/catalogue/menus_ingredients"
        className="bg-[#0D2137] text-white font-bold px-6 py-3 rounded-xl flex items-center gap-2 hover:bg-amber-400 hover:text-gray-900 transition-all">
        <ShoppingCart size={16}/> {t('cart_empty_cta')}
      </Link>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F5EFE6]">
      {/* Header */}
      <div className="bg-[#0D2137] px-6 py-6">
        <div className="max-w-6xl mx-auto flex items-center justify-between">
          <div>
            <h1 className="font-serif text-white font-bold text-2xl">🛒 {t('cart_title')}</h1>
            <p className="text-white/50 text-xs mt-0.5">{lignes.length} article{lignes.length>1?'s':''} · {Object.keys(grouped).length} section{Object.keys(grouped).length>1?'s':''}</p>
          </div>
          <Link to="/catalogue/menus_ingredients"
            className="text-white/60 hover:text-white text-xs flex items-center gap-1 transition-colors">
            + {t('cart_continue_shopping')}
          </Link>
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-4 py-6 grid lg:grid-cols-3 gap-6">
        {/* Articles groupés par section */}
        <div className="lg:col-span-2 space-y-4">
          {/* Barre de sélection */}
          <div className="bg-white rounded-2xl shadow-sm px-4 py-3 flex items-center justify-between">
            <p className="text-xs font-semibold text-[#0D2137]">
              <span className="text-amber-500 font-bold">{selectionnes.length}</span>/{lignes.length} article{lignes.length>1?'s':''} à commander
            </p>
            <button onClick={() => setAllSelected(!toutCoche)}
              className="text-xs font-bold text-[#0D2137] hover:text-amber-500 transition-colors">
              {toutCoche ? 'Tout décocher' : 'Tout sélectionner'}
            </button>
          </div>
          {Object.entries(grouped).map(([sec, { label, lignes: items }]) => (
            <div key={sec} className="bg-white rounded-2xl shadow-sm overflow-hidden">
              {/* Header section */}
              <div className="bg-gray-50 px-4 py-2.5 border-b border-gray-100 flex items-center gap-2">
                <span className="text-base">{SECTION_ICONS[sec] || '📦'}</span>
                <span className="text-xs font-bold text-[#0D2137] uppercase tracking-wide">{label}</span>
                <span className="ml-auto text-xs text-gray-400">{items.length} article{items.length>1?'s':''}</span>
              </div>
              {/* Items */}
              <div className="divide-y divide-gray-50">
                {items.map(l => {
                  const k = l.key || l.produit.id
                  const sel = l.selected !== false
                  return (
                  <div key={k} className={`p-4 flex gap-3 items-start transition-opacity ${sel ? '' : 'opacity-45'}`}>
                    <button onClick={() => toggleSelect(k)}
                      title={sel ? 'Ne pas commander cet article' : 'Commander cet article'}
                      className={`w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 mt-4 transition-all ${
                        sel ? 'bg-[#0D2137] border-[#0D2137] text-white' : 'border-gray-300 bg-white hover:border-[#0D2137]'}`}>
                      {sel && <Check size={12}/>}
                    </button>
                    <div className="w-14 h-14 rounded-xl overflow-hidden shrink-0 bg-gray-100 flex items-center justify-center">
                      {l.custom
                        ? <span className="text-xl">📝</span>
                        : <SafeImg src={getImageUrl(l.produit.image_url)} alt={l.produit.nom} className="w-full h-full object-cover"/>}
                    </div>
                    <div className="flex-1 min-w-0">
                      <h3 className="font-semibold text-[#0D2137] text-sm truncate">{l.note || l.produit.nom}</h3>
                      {l.custom && (
                        <p className="text-[10px] text-amber-600 font-semibold mt-0.5">Article personnalisé · prix estimatif</p>
                      )}
                      {l.ingredients?.length > 0 && (
                        <p className="text-xs text-gray-400 mt-0.5">✏️ {l.ingredients.length} ingrédient(s) personnalisé(s)</p>
                      )}
                      <div className="flex items-center justify-between mt-2">
                        <div className="flex items-center gap-1.5">
                          <button onClick={() => setQty(k, l.quantite - 1)}
                            className="w-7 h-7 rounded-full bg-gray-100 hover:bg-gray-200 flex items-center justify-center transition-colors">
                            <Minus size={11}/>
                          </button>
                          <span className="font-bold text-[#0D2137] w-6 text-center text-sm">{l.quantite}</span>
                          <button onClick={() => setQty(k, l.quantite + 1)}
                            className="w-7 h-7 rounded-full bg-[#0D2137] text-white hover:bg-amber-400 hover:text-gray-900 flex items-center justify-center transition-all">
                            <Plus size={11}/>
                          </button>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-amber-500 font-bold text-sm">{(l.prixUnit * l.quantite).toLocaleString()} F</span>
                          <button onClick={() => remove(k)} title="Retirer cet article"
                            className="w-7 h-7 rounded-full bg-red-50 text-red-400 hover:bg-red-100 hover:text-red-500 transition-colors flex items-center justify-center">
                            <Trash2 size={13}/>
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )})}
              </div>
            </div>
          ))}

          {/* Enregistrer le panier */}
          <button onClick={ouvrirListe}
            className="w-full border-2 border-dashed border-gray-300 rounded-2xl py-4 text-gray-400 text-sm font-medium hover:border-[#0D2137] hover:text-[#0D2137] transition-colors flex items-center justify-center gap-2">
            <Heart size={15}/> Enregistrer ce panier comme liste favorite
          </button>
        </div>

        {/* Récapitulatif sticky */}
        <div className="space-y-4">
          <div className="bg-white rounded-2xl shadow-sm p-5 sticky top-24">
            <h3 className="font-bold text-[#0D2137] text-sm mb-4 pb-3 border-b border-gray-100">Récapitulatif commande</h3>

            {/* Mini-liste */}
            <div className="space-y-2 mb-4 max-h-40 overflow-y-auto">
              {selectionnes.length === 0 && (
                <p className="text-xs text-gray-400 italic">Aucun article sélectionné — cochez ceux que vous voulez commander.</p>
              )}
              {selectionnes.map(l => (
                <div key={l.key || l.produit.id} className="flex justify-between text-xs text-gray-600">
                  <span className="truncate flex-1">{l.note || l.produit.nom} ×{l.quantite}</span>
                  <span className="font-semibold ml-2 shrink-0">{(l.prixUnit*l.quantite).toLocaleString()} F</span>
                </div>
              ))}
            </div>

            <div className="space-y-2 text-sm border-t border-gray-100 pt-3">
              <div className="flex justify-between text-gray-500">
                <span>Sous-total ({selectionnes.length} art.)</span>
                <span>{sousTotal.toLocaleString()} F</span>
              </div>
              <div className="flex justify-between text-gray-500">
                <span>Frais de livraison
                  <span className="block text-[9px] text-gray-400 font-normal">
                    {fraisInfo ? 'estimé — adresse par défaut' : 'dès'}
                  </span>
                </span>
                <span>{fraisLiv.toLocaleString()} F</span>
              </div>
              <div className="flex justify-between text-gray-500">
                <span>Frais de courses au marché
                  {(fraisInfo?.courses_gratuites_restantes ?? 0) > 0 && (
                    <span className="block text-[9px] text-green-600 font-semibold">
                      {fraisInfo.courses_gratuites_restantes} course{fraisInfo.courses_gratuites_restantes > 1 ? 's' : ''} gratuite{fraisInfo.courses_gratuites_restantes > 1 ? 's' : ''} restante{fraisInfo.courses_gratuites_restantes > 1 ? 's' : ''}
                    </span>
                  )}
                </span>
                <span className={fraisCourses === 0 ? 'text-green-600 font-semibold' : ''}>
                  {fraisCourses === 0 ? 'Offerts 🎁' : `${fraisCourses.toLocaleString()} F`}
                </span>
              </div>
              {/* Points */}
              <div className="flex items-center gap-1 text-xs text-amber-600 bg-amber-50 px-2.5 py-1.5 rounded-lg">
                <Star size={11} fill="currentColor"/> +{points} points fidélité gagnés
              </div>
              <div className="flex justify-between font-bold text-[#0D2137] pt-2 border-t border-gray-100 text-base">
                <span>Total</span>
                <span className="text-amber-500">{total.toLocaleString()} F</span>
              </div>
            </div>

            {selectionnes.length === 0 ? (
              <button disabled
                className="w-full mt-4 bg-gray-200 text-gray-400 font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 text-sm cursor-not-allowed">
                Sélectionnez des articles <ArrowRight size={15}/>
              </button>
            ) : (
              <Link to="/commande"
                className="w-full mt-4 bg-[#0D2137] hover:bg-amber-400 hover:text-gray-900 text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 transition-all text-sm shadow">
                Commander {selectionnes.length} article{selectionnes.length>1?'s':''} <ArrowRight size={15}/>
              </Link>
            )}
            <Link to="/catalogue/menus_ingredients"
              className="w-full mt-2 border border-gray-200 text-gray-500 hover:border-[#0D2137] hover:text-[#0D2137] font-medium py-2.5 rounded-xl flex items-center justify-center gap-2 transition-all text-xs">
              + Continuer mes achats
            </Link>
          </div>
        </div>
      </div>

      {/* Modale : nom de la liste favorite */}
      {favModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/50" onClick={() => !favSaving && setFavModal(false)}/>
          <div className="relative bg-white rounded-2xl shadow-xl w-full max-w-sm p-6">
            <div className="w-12 h-12 rounded-full bg-pink-50 text-pink-500 flex items-center justify-center mx-auto mb-4">
              <Heart size={24}/>
            </div>
            <h3 className="text-lg font-bold text-[#0D2137] text-center">Enregistrer comme liste</h3>
            <p className="text-sm text-gray-500 text-center mt-1">
              {lignes.length} article{lignes.length > 1 ? 's' : ''} du panier seront enregistrés
            </p>
            <input
              autoFocus
              value={favNom}
              onChange={e => setFavNom(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') enregistrerListe() }}
              placeholder="Ex : Courses de la semaine"
              maxLength={60}
              className="w-full mt-4 border border-gray-200 rounded-xl px-4 py-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#0D2137]/20 focus:border-[#0D2137]"/>
            <div className="flex gap-3 mt-5">
              <button onClick={() => setFavModal(false)} disabled={favSaving}
                className="flex-1 border border-gray-200 text-gray-600 font-medium py-2.5 rounded-xl text-sm hover:bg-gray-50 transition-colors disabled:opacity-50">
                Annuler
              </button>
              <button onClick={enregistrerListe} disabled={favSaving || !favNom.trim()}
                className="flex-1 bg-[#0D2137] text-white font-bold py-2.5 rounded-xl text-sm hover:bg-amber-400 hover:text-gray-900 transition-colors disabled:opacity-50 flex items-center justify-center gap-2">
                {favSaving ? <RefreshCw size={14} className="animate-spin"/> : <Heart size={14}/>}
                Enregistrer
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

// ── CHECKOUT ─────────────────────────────────────────────────
export function Checkout() {
  const t = useT()
  const { lignes, removeKeys } = usePanier(s => ({ lignes: s.lignes, removeKeys: s.removeKeys }))
  // Ne commander que les articles cochés au panier — les autres y restent
  const lignesSel = lignes.filter(l => l.selected !== false)
  const aPrixMarche = lignesSel.some(l => (l.prixUnit || 0) <= 0)  // articles « au marché » sans prix
  const sousTotal = lignesSel.reduce((a,l)=>a+l.prixUnit*l.quantite,0)
  const { isAuth, user } = useAuth()
  const navigate = useNavigate()

  const [adresses, setAdresses] = useState([])
  const [step, setStep] = useState(1)
  const [sel, setSel]   = useState({ adresseId: null, creneau: null, date: '', mode: 'mtn_mobile_money', tel: '' })
  // Poids calculé automatiquement (le client n'a pas à le deviner) :
  // • menu avec ingrédients → somme RÉELLE des ingrédients choisis
  //   (g → /1000, cl → ×0.01 kg, pcs → ~0.15 kg/pièce)
  // • produit simple → quantité × poids_kg du produit
  // POIDS_ING importé depuis ../utils/unites
  const poidsLigne = (l) => {
    if (l.ingredients?.length > 0) {
      const poidsIngredients = l.ingredients.reduce((a, i) =>
        a + (parseFloat(i.quantite) || 0) * (POIDS_ING[i.unite] ?? 0.15), 0)
      return poidsIngredients * l.quantite
    }
    return l.quantite * (parseFloat(l.produit?.poids_kg) || 0.5)
  }
  const poidsKg = Math.round(lignesSel.reduce((a, l) => a + poidsLigne(l), 0) * 10) / 10
  const [fraisInfo, setFraisInfo]     = useState(null)   // résultat API /zones-livraison/calcul
  const [fraisLoading, setFraisLoading] = useState(false)
  const [cmdNumero, setCmdNumero]     = useState('')
  const [lignesSnap, setLignesSnap]   = useState([])
  const [prixAConfirmer, setPrixAConfirmer] = useState(false)
  const [totauxSnap, setTotauxSnap]   = useState({ sous: 0, frais: 0, total: 0, points: 0, reduction: 0 })
  const [avantages, setAvantages]     = useState([])
  const [avantageSel, setAvantageSel] = useState(null)
  const [loading, setLoading]         = useState(false)
  const [newAdr, setNewAdr]           = useState({ quartier:'', ville:'Yaoundé', libelle:'Domicile' })
  const [showNewAdr, setShowNewAdr]   = useState(false)
  const [cmdPaiement, setCmdPaiement] = useState(null) // {id, numero} → affiche le paiement intégré

  const PRODUIT_TEST = '88a2bd29-d234-4ec8-a35b-6470be95d328'
  // Frais calculés dynamiquement (formule combinée distance + poids) — minimum 1000 F, gratuit pour le produit test
  const fraisLiv = lignesSel.length > 0 && lignesSel.every(l => l.produit.id === PRODUIT_TEST) ? 0 : Math.max(1000, fraisInfo ? (fraisInfo.frais_total ?? fraisInfo.frais_fcfa ?? 1000) : 1000)
  // Coupon fidélité échangé — pas applicable aux paniers « au marché » (prix non définitifs)
  const prixAConfirmerCart = lignesSel.some(l => (l.prixUnit || 0) <= 0)
  const avActif = prixAConfirmerCart ? null : avantages.find(a => a.id === avantageSel) || null
  const reductionAv = avActif
    ? Math.min(avActif.type_avantage === 'reduction_pct'
        ? Math.round(sousTotal * (parseFloat(avActif.valeur_avantage) || 0) / 100)
        : avActif.type_avantage === 'produit' ? (parseInt(avActif.valeur_avantage) || 0) : 0, sousTotal)
    : 0
  const fraisEff = avActif?.type_avantage === 'livraison' ? 0 : fraisLiv
  const fraisCourses = fraisLiv === 0 ? 0 : (fraisInfo?.frais_courses_fcfa ?? 500)
  const total    = Math.max(0, sousTotal + fraisEff + fraisCourses - reductionAv)
  const points   = Math.floor(total / 500)

  useEffect(() => {
    if (!isAuth) { navigate('/connexion'); return }
    if (lignesSel.length === 0) { navigate('/panier'); return }
    api.get('/adresses/').then(r => { setAdresses(r.data); if (r.data.length > 0) setSel(s => ({...s, adresseId: r.data[0].id})) }).catch(() => {})
    api.get('/fidelite/avantages').then(r => setAvantages((r.data || []).filter(a => a.statut === 'active'))).catch(() => {})
  }, [isAuth])

  // Recalcul automatique à chaque changement d'adresse ou de poids
  const recalcFrais = useCallback(async (adresseId, kg) => {
    if (!adresseId) return
    setFraisLoading(true)
    try {
      const { data } = await api.post('/zones-livraison/calcul', { adresse_id: adresseId, poids_kg: kg })
      setFraisInfo(data)
    } catch { /* garde le tarif par défaut */ }
    finally { setFraisLoading(false) }
  }, [])

  useEffect(() => {
    if (sel.adresseId) recalcFrais(sel.adresseId, poidsKg)
  }, [sel.adresseId, poidsKg])

  const addAdresse = async () => {
    try {
      const { data } = await api.post('/adresses/', newAdr)
      setAdresses(a => [...a, data])
      setSel(s => ({...s, adresseId: data.id}))
      setShowNewAdr(false)
      toast.success('Adresse ajoutée')
    } catch { toast.error('Erreur lors de l\'ajout') }
  }

  const passer = async () => {
    setLoading(true)
    trackBeginCheckout(lignesSel, total)
    try {
      const payload = {
        adresse_id: sel.adresseId,
        creneau: sel.creneau,
        date_livraison: sel.date,
        mode_paiement: sel.mode,
        telephone_paiement: sel.tel || user?.telephone,
        poids_estime_kg: poidsKg,
        avantage_id: avActif?.id || null,
        lignes: lignesSel.map(l => ({
          produit_id: l.produit.id,
          section_id: l.produit.section?.id || l.produit.section_id,
          quantite: l.quantite,
          prix_unitaire: l.prixUnit,
          note_ligne: l.note || null,
          ingredients: l.ingredients?.map(i => ({ingredient_id: i.ingredient_id, quantite: i.quantite, unite: i.unite, prix_choisi: i.prix_choisi})) || [],
        }))
      }
      const { data: cmd } = await api.post('/commandes/', payload)

      // Articles « au marché » : pas de paiement tant que l'agent n'a pas fixé les prix
      if (cmd.statut === 'prix_a_confirmer') {
        setCmdNumero(cmd.numero); setLignesSnap(lignesSel)
        setTotauxSnap({ sous: sousTotal, frais: fraisEff, courses: fraisCourses, total, points, reduction: reductionAv })
        setPrixAConfirmer(true)
        removeKeys(lignesSel.map(l => l.key || l.produit.id))
        setStep(4); return
      }

      // Initier le paiement selon le mode choisi
      if (sel.mode === 'stripe' || sel.mode === 'paypal') {
        // Paiement intégré : le client reste sur la page, le formulaire
        // sécurisé (Stripe Elements / boutons PayPal) s'affiche ici même.
        sessionStorage.setItem('pending_order', JSON.stringify({id: cmd.id, numero: cmd.numero, lignes: lignesSel, mode: sel.mode}))
        setCmdNumero(cmd.numero)
        setLignesSnap(lignesSel)
        setTotauxSnap({ sous: sousTotal, frais: fraisEff, courses: fraisCourses, total, points, reduction: reductionAv })
        setCmdPaiement({ id: cmd.id, numero: cmd.numero })
        return
      } else if (sel.mode === 'mtn_mobile_money' || sel.mode === 'orange_money') {
        const { data: momoRes } = await api.post(`/commandes/${cmd.id}/initier-paiement`, {
          telephone_paiement: sel.tel || user?.telephone,
          callback_url: `${window.location.origin}/commande/succes?cmd=${cmd.id}&mode=momo`,
        })
        if (momoRes.simulation) {
          await api.post(`/commandes/${cmd.id}/payer`)
        } else if (momoRes.fallback_to_hosted && momoRes.checkout_url) {
          // Push USSD impossible (compte sandbox ou canal indisponible) → page NotchPay hébergée
          sessionStorage.setItem('pending_order', JSON.stringify({id: cmd.id, numero: cmd.numero, lignes: lignesSel, mode: 'momo'}))
          window.location.href = momoRes.checkout_url
          return
        } else if (momoRes.success) {
          // Flux natif : le USSD push a été envoyé → redirige vers page d'attente avec polling
          sessionStorage.setItem('pending_order', JSON.stringify({id: cmd.id, numero: cmd.numero, lignes: lignesSel, mode: 'momo'}))
          navigate(`/commande/succes?cmd=${cmd.id}&mode=momo&operator=${momoRes.operator || ''}&tel=${encodeURIComponent(sel.tel || user?.telephone)}`)
          return
        } else {
          throw new Error(momoRes.error || 'Échec initiation Mobile Money')
        }
      } else {
        // Espèces à la livraison
        await api.post(`/commandes/${cmd.id}/payer`)
      }
      setCmdNumero(cmd.numero)
      setLignesSnap(lignesSel)
      setTotauxSnap({ sous: sousTotal, frais: fraisEff, courses: fraisCourses, total, points, reduction: reductionAv })
      // Ne retirer que les articles commandés — les décochés restent au panier
      removeKeys(lignesSel.map(l => l.key || l.produit.id))
      setStep(4)
    } catch(err) {
      toast.error(err.message || apiErr(err, 'Erreur lors de la commande'))
    } finally { setLoading(false) }
  }

  const CRENEAUX = [
    { val:'matin_8h_10h',  label:'Matin',  time:'8h – 10h', emoji:'🌅' },
    { val:'midi_12h_14h',  label:'Midi',   time:'12h – 14h',emoji:'☀️' },
    { val:'soir_17h_19h',  label:'Soir',   time:'17h – 19h',emoji:'🌆' },
  ]
  const MODES = [
    { val:'mtn_mobile_money', label:t('payment_mtn'),    logo:'/images/paiements/mtn-momo.svg' },
    { val:'orange_money',     label:t('payment_orange'), logo:'/images/paiements/orange-money.svg' },
    { val:'stripe',           label:t('payment_stripe'), logo:'/images/paiements/stripe.svg' },
    { val:'paypal',           label:t('payment_paypal'), logo:'/images/paiements/paypal.svg' },
    { val:'especes',          label:t('payment_cash'),   emoji:'💵' },
  ]

  if (step === 4) return (
    <div className="min-h-screen bg-[#F5EFE6] flex items-center justify-center px-4 py-10">
      <div className="bg-white rounded-2xl shadow-sm w-full max-w-sm">
        {/* En-tête confirmation */}
        <div className="bg-[#0D2137] rounded-t-2xl px-6 py-6 text-center">
          <div className="w-16 h-16 bg-green-400 rounded-full flex items-center justify-center mx-auto mb-3">
            <Check size={30} className="text-white"/>
          </div>
          <h2 className="text-white font-bold text-xl">{prixAConfirmer ? 'Commande enregistrée !' : 'Commande confirmée !'}</h2>
          <p className="text-amber-400 font-bold text-lg mt-1">{cmdNumero}</p>
        </div>

        {prixAConfirmer && (
          <div className="mx-5 mt-4 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3">
            <p className="text-xs font-bold text-amber-700">💰 Prix en cours de confirmation</p>
            <p className="text-[11px] text-amber-600 mt-1 leading-relaxed">
              Notre agent vérifie le prix réel de vos articles au marché.
              Vous serez notifié dès que votre total est confirmé — vous paierez ensuite.
            </p>
          </div>
        )}

        {/* FACTURE */}
        <div className="px-5 py-4">
          <p className="text-[10px] font-bold text-gray-400 uppercase tracking-widest mb-3">Facture</p>

          {/* Lignes produits */}
          <div className="space-y-1 mb-3 max-h-32 overflow-y-auto">
            {lignesSnap.map(l => (
              <div key={l.key || l.produit?.id || Math.random()} className="flex justify-between text-xs text-gray-600">
                <span className="truncate flex-1">{l.note || l.produit?.nom} <span className="text-gray-400">×{l.quantite}</span></span>
                <span className="font-semibold ml-2 shrink-0">{l.prixUnit > 0 ? `${(l.prixUnit * l.quantite).toLocaleString()} F` : 'au marché'}</span>
              </div>
            ))}
          </div>

          <div className="border-t border-gray-100 pt-2 space-y-1.5">
            <div className="flex justify-between text-sm text-gray-500">
              <span>Sous-total produits</span>
              <span>{totauxSnap.sous.toLocaleString()} F</span>
            </div>

            {(totauxSnap.courses || 0) > 0 ? (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Frais de courses au marché</span>
                <span className="font-semibold text-[#0D2137]">{totauxSnap.courses.toLocaleString()} F</span>
              </div>
            ) : (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Frais de courses au marché</span>
                <span className="text-green-600 font-semibold">Offerts 🎁</span>
              </div>
            )}

            {/* Détail livraison — masqué quand le calcul est plafonné au minimum (≤ 1 000 F) */}
            {(totauxSnap.frais || 0) <= 1000 ? (
              <div className="flex justify-between text-sm">
                <span className="text-gray-500">Livraison</span>
                <span className="font-semibold text-[#0D2137]">{(totauxSnap.frais || 0).toLocaleString()} F</span>
              </div>
            ) : (
            <div className="bg-blue-50 rounded-xl p-2.5 space-y-1">
                <p className="text-[10px] font-bold text-blue-600 mb-1">
                  Livraison {fraisInfo?.zone_nom ? `— ${fraisInfo.zone_nom}` : ''}
                  {fraisInfo?.distance_km ? ` (${fraisInfo.distance_km} km)` : ''}
                </p>
                {fraisInfo?.frais_base > 0 && (
                  <div className="flex justify-between text-[10px] text-gray-500">
                    <span>Prise en charge</span><span>{fraisInfo.frais_base.toLocaleString()} F</span>
                  </div>
                )}
                {fraisInfo?.part_distance > 0 && (
                  <div className="flex justify-between text-[10px] text-gray-500">
                    <span>{fraisInfo.distance_km} km × {fraisInfo.prix_par_km} F/km</span>
                    <span>{fraisInfo.part_distance.toLocaleString()} F</span>
                  </div>
                )}
                {(fraisInfo?.part_poids || 0) > 0 && (
                  <div className="flex justify-between text-[10px] text-gray-500">
                    <span>{poidsKg} kg × {fraisInfo.prix_par_kg} F/kg</span>
                    <span>{fraisInfo.part_poids.toLocaleString()} F</span>
                  </div>
                )}
                {(fraisInfo?.majoration || 0) > 0 && (
                  <div className="flex justify-between text-[10px] text-amber-600">
                    <span>Heure de pointe (+{fraisInfo.majoration_pct}%)</span>
                    <span>+{fraisInfo.majoration.toLocaleString()} F</span>
                  </div>
                )}
                <div className="flex justify-between text-xs font-bold text-[#0D2137] pt-1 border-t border-blue-200">
                  <span>Total livraison</span>
                  <span>{totauxSnap.frais.toLocaleString()} F</span>
                </div>
              </div>
            )}

            {(totauxSnap.reduction || 0) > 0 && (
              <div className="flex justify-between text-sm text-green-600 font-semibold">
                <span>🎁 Avantage fidélité</span>
                <span>−{totauxSnap.reduction.toLocaleString()} F</span>
              </div>
            )}

            {/* TOTAL */}
            <div className="flex justify-between font-bold text-[#0D2137] text-lg pt-2 border-t-2 border-[#0D2137]/10">
              <span>{prixAConfirmer ? 'TOTAL PROVISOIRE' : 'TOTAL'}</span>
              <span className="text-amber-500">{totauxSnap.total.toLocaleString()} F</span>
            </div>
            {prixAConfirmer && (
              <p className="text-[10px] text-gray-400 text-right">sera recalculé après confirmation des prix au marché</p>
            )}
          </div>

          <div className="mt-3 bg-amber-50 rounded-xl p-2.5 text-xs text-amber-700 text-center">
            ⭐ +{totauxSnap.points} points fidélité crédités à la livraison
          </div>
          <div className="mt-2 bg-blue-50 rounded-xl p-2.5 text-xs text-blue-700 text-center">
            {prixAConfirmer
              ? '💰 Rien à payer maintenant — vous serez notifié quand l\'agent confirme les prix'
              : '🛵 Votre livreur se rend au marché — vous serez notifié à chaque étape'}
          </div>
        </div>

        <div className="flex gap-2 px-5 pb-5">
          <Link to="/commandes" className="flex-1 bg-[#0D2137] text-white font-bold py-3 rounded-xl text-sm hover:bg-amber-400 hover:text-gray-900 transition-all text-center">
            Suivre ma commande
          </Link>
          <Link to="/" className="flex-1 border border-gray-200 text-gray-600 font-medium py-3 rounded-xl text-sm hover:border-[#0D2137] transition-all text-center">
            Accueil
          </Link>
        </div>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#F5EFE6]">
      {/* Header */}
      <div className="bg-[#0D2137] px-6 py-5">
        <div className="max-w-5xl mx-auto">
          <h1 className="font-serif text-white font-bold text-xl">Finaliser la commande</h1>
          {/* Stepper */}
          <div className="flex items-center gap-0 mt-4">
            {[['📍','Adresse'],['🕐','Créneau'],['💳','Paiement']].map(([emoji, label], i) => (
              <div key={label} className="flex items-center flex-1">
                <div className={`flex items-center gap-1.5 text-xs font-bold px-3 py-1.5 rounded-full transition-all
                  ${step === i+1 ? 'bg-amber-400 text-gray-900' : step > i+1 ? 'bg-green-500 text-white' : 'bg-white/15 text-white/50'}`}>
                  {step > i+1 ? <Check size={10}/> : <span>{emoji}</span>}
                  {label}
                </div>
                {i < 2 && <div className={`flex-1 h-0.5 mx-1 ${step > i+1 ? 'bg-green-400' : 'bg-white/20'}`}/>}
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-5xl mx-auto px-4 py-6 grid lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2">
          {/* ÉTAPE 1 : ADRESSE */}
          {step === 1 && (
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h2 className="font-bold text-[#0D2137] text-base mb-4 flex items-center gap-2"><MapPin size={16} className="text-amber-500"/> Adresse de livraison</h2>
              <div className="bg-blue-50 border border-blue-100 rounded-xl p-3 mb-4 text-xs">
                <p className="font-bold text-blue-700 mb-1">🛵 Zones de livraison couvertes</p>
                <div className="flex flex-wrap gap-2 text-blue-600">
                  <span className="bg-white px-2 py-0.5 rounded-full border border-blue-200">📍 Yaoundé — tous quartiers</span>
                  <span className="bg-white px-2 py-0.5 rounded-full border border-blue-200">📍 Douala — tous quartiers</span>
                </div>
                <p className="text-blue-500 mt-1.5">Frais à partir de 1000 F</p>
              </div>
              {adresses.length > 0 ? (
                <div className="space-y-2 mb-4">
                  {adresses.map(a => (
                    <button key={a.id} onClick={() => setSel(s => ({...s, adresseId: a.id}))}
                      className={`w-full text-left p-4 rounded-xl border-2 transition-all
                        ${sel.adresseId === a.id ? 'border-[#0D2137] bg-[#0D2137]/5' : 'border-gray-200 hover:border-[#0D2137]/30'}`}>
                      <div className="flex items-center gap-2">
                        <span className="text-sm">📍</span>
                        <p className="font-semibold text-[#0D2137] text-sm">{a.libelle}</p>
                        {sel.adresseId === a.id && <Check size={14} className="ml-auto text-[#0D2137]"/>}
                      </div>
                      <p className="text-gray-500 text-xs mt-0.5 pl-5">{a.quartier}, {a.ville}</p>
                    </button>
                  ))}
                </div>
              ) : null}
              {!showNewAdr ? (
                <button onClick={() => setShowNewAdr(true)}
                  className="w-full border-2 border-dashed border-gray-300 rounded-xl py-3 text-gray-400 text-sm hover:border-[#0D2137] hover:text-[#0D2137] transition-colors">
                  + Ajouter une adresse
                </button>
              ) : (
                <div className="border border-gray-200 rounded-xl p-4 space-y-3 bg-gray-50">
                  <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]" placeholder="Libellé (ex: Domicile)" value={newAdr.libelle} onChange={e => setNewAdr({...newAdr, libelle: e.target.value})}/>
                  <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]" placeholder="Quartier *" required value={newAdr.quartier} onChange={e => setNewAdr({...newAdr, quartier: e.target.value})}/>
                  <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]" placeholder="Ville" value={newAdr.ville} onChange={e => setNewAdr({...newAdr, ville: e.target.value})}/>
                  <BoutonGPS onCoords={c => setNewAdr(n => ({ ...n, ...c }))}/>
                  <div className="flex gap-2">
                    <button onClick={addAdresse} disabled={!newAdr.quartier} className="flex-1 bg-[#0D2137] text-white text-sm py-2 rounded-xl font-semibold hover:bg-amber-400 hover:text-gray-900 transition-all disabled:opacity-40">Ajouter</button>
                    <button onClick={() => setShowNewAdr(false)} className="flex-1 border border-gray-200 text-gray-500 text-sm py-2 rounded-xl font-medium">Annuler</button>
                  </div>
                </div>
              )}
              <button onClick={() => setStep(2)} disabled={!sel.adresseId}
                className="w-full mt-4 bg-[#0D2137] text-white font-bold py-3.5 rounded-xl flex items-center justify-center gap-2 hover:bg-amber-400 hover:text-gray-900 transition-all text-sm disabled:opacity-40">
                Choisir le créneau <ArrowRight size={15}/>
              </button>
            </div>
          )}

          {/* ÉTAPE 2 : CRÉNEAU + POIDS */}
          {step === 2 && (
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h2 className="font-bold text-[#0D2137] text-base mb-4 flex items-center gap-2"><Clock size={16} className="text-amber-500"/> Créneau de livraison</h2>
              <div className="mb-4">
                <label className="text-xs font-bold text-gray-500 mb-2 block">📅 Date de livraison</label>
                <input type="date" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]" min={new Date().toISOString().split('T')[0]}
                  value={sel.date} onChange={e => setSel(s => ({...s, date: e.target.value}))}/>
              </div>
              <label className="text-xs font-bold text-gray-500 mb-3 block">⏰ Heure de livraison</label>
              <div className="grid grid-cols-3 gap-3 mb-5">
                {CRENEAUX.map(c => (
                  <button key={c.val} onClick={() => setSel(s => ({...s, creneau: c.val}))}
                    className={`py-5 rounded-xl border-2 text-center transition-all
                      ${sel.creneau === c.val ? 'border-[#0D2137] bg-[#0D2137] text-white shadow-md' : 'border-gray-200 hover:border-[#0D2137]/40 text-[#0D2137]'}`}>
                    <div className="text-2xl mb-1">{c.emoji}</div>
                    <div className="font-bold text-sm">{c.label}</div>
                    <div className="text-xs opacity-70 mt-0.5">{c.time}</div>
                  </button>
                ))}
              </div>

              {/* Poids estimé automatiquement */}
              <div className="mb-5 border border-gray-100 rounded-xl p-4 bg-gray-50">
                <label className="text-xs font-bold text-gray-500 mb-2 flex items-center gap-1">
                  ⚖️ Poids estimé de la commande
                  {fraisLoading && <span className="w-3.5 h-3.5 border-2 border-gray-300 border-t-[#0D2137] rounded-full animate-spin inline-block ml-1"/>}
                </label>
                <div className="flex items-center justify-between bg-white border border-gray-200 rounded-xl px-3 py-2.5">
                  <span className="text-sm font-bold text-[#0D2137]">≈ {poidsKg} kg</span>
                  <span className="text-[10px] text-emerald-600 font-semibold bg-emerald-50 px-2 py-0.5 rounded-full">calculé automatiquement</span>
                </div>
                <p className="text-[10px] text-gray-400 mt-1.5">Somme du poids des produits et des ingrédients bruts de vos menus. Le livreur confirmera le poids réel au marché.</p>
                {fraisInfo && fraisInfo.prix_par_kg > 0 && poidsKg > 0 && (
                  <div className="mt-2 text-xs text-blue-600 bg-blue-50 rounded-lg px-3 py-2">
                    {poidsKg} kg × {fraisInfo.prix_par_kg} F/kg = +{(fraisInfo.part_poids||0).toLocaleString()} F de supplément
                  </div>
                )}
              </div>

              <div className="flex gap-3">
                <button onClick={() => setStep(1)} className="flex-1 border border-gray-200 text-gray-500 font-medium py-3 rounded-xl text-sm hover:border-[#0D2137] transition-colors">← Retour</button>
                <button onClick={() => setStep(3)} disabled={!sel.creneau || !sel.date}
                  className="flex-2 flex-1 bg-[#0D2137] text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 text-sm hover:bg-amber-400 hover:text-gray-900 transition-all disabled:opacity-40">
                  Paiement <ArrowRight size={14}/>
                </button>
              </div>
            </div>
          )}

          {/* ÉTAPE 3 : PAIEMENT */}
          {step === 3 && cmdPaiement && (
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h2 className="font-bold text-[#0D2137] text-base mb-1 flex items-center gap-2">
                <CreditCard size={16} className="text-amber-500"/> Finaliser le paiement
              </h2>
              <p className="text-xs text-gray-400 mb-4">Commande <b className="text-[#0D2137]">{cmdPaiement.numero}</b> — {totauxSnap.total.toLocaleString()} F</p>
              <PaiementIntegre
                cmdId={cmdPaiement.id}
                numero={cmdPaiement.numero}
                total={totauxSnap.total}
                mode={sel.mode}
                onSuccess={() => {
                  removeKeys(lignesSel.map(l => l.key || l.produit.id))
                  setCmdPaiement(null)
                  setStep(4)
                }}
                onError={(msg) => toast.error(msg)}
              />
              <div className="bg-green-50 rounded-xl p-3 mt-4 text-xs text-green-700">
                🔒 Paiement chiffré de bout en bout — aucune donnée bancaire ne transite par nos serveurs.
              </div>
              <button onClick={() => setCmdPaiement(null)}
                className="w-full mt-3 text-xs text-gray-400 hover:text-gray-600 py-2">
                ← Changer de mode de paiement
              </button>
            </div>
          )}
          {step === 3 && !cmdPaiement && (
            <div className="bg-white rounded-2xl shadow-sm p-6">
              <h2 className="font-bold text-[#0D2137] text-base mb-4 flex items-center gap-2"><CreditCard size={16} className="text-amber-500"/> {t('checkout_payment')}</h2>
              {aPrixMarche && (
                <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 mb-4 text-xs text-amber-700 leading-relaxed">
                  💰 <strong>Vous ne paierez pas maintenant.</strong> Des articles « au marché » n'ont pas de prix :
                  notre agent confirmera le montant réel, puis vous serez notifié pour payer avec le mode choisi ci-dessous.
                </div>
              )}
              <div className="space-y-3 mb-5">
                {MODES.map(m => (
                  <button key={m.val} onClick={() => setSel(s => ({...s, mode: m.val}))}
                    className={`w-full text-left p-4 rounded-xl border-2 flex items-center gap-3 transition-all
                      ${sel.mode === m.val ? 'border-[#0D2137] bg-[#0D2137]/5 shadow-sm' : 'border-gray-200 hover:border-[#0D2137]/30'}`}>
                    {m.logo
                      ? <img src={m.logo} alt={m.label} className="w-16 h-9 object-contain rounded shrink-0"/>
                      : <span className="text-2xl">{m.emoji}</span>}
                    <div className="flex-1">
                      <p className="font-bold text-[#0D2137] text-sm">{m.label}</p>
                      <p className="text-xs text-gray-400">{m.val === 'especes' ? t('payment_pay_on_delivery') : t('payment_instant')}</p>
                    </div>
                    {sel.mode === m.val && <Check size={16} className="text-[#0D2137] shrink-0"/>}
                  </button>
                ))}
              </div>
              {(sel.mode === 'mtn_mobile_money' || sel.mode === 'orange_money') && (
                <div className="mb-5">
                  <label className="text-xs font-bold text-gray-500 mb-1.5 block">{t('payment_phone_label')}</label>
                  <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]"
                    placeholder={t('payment_phone_placeholder')} value={sel.tel} onChange={e => setSel(s => ({...s, tel: e.target.value}))}/>
                  {total < 200 && (
                    <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-xs text-amber-700 leading-relaxed">
                      ⚠️ <strong>Montant minimum Mobile Money : 200 F.</strong> Votre total est de {total.toLocaleString()} F —
                      ajoutez des articles, ou choisissez le paiement en espèces à la livraison.
                    </div>
                  )}
                </div>
              )}
              {sel.mode === 'stripe' && (
                <div className="mb-5 bg-blue-50 border border-blue-100 rounded-xl p-3 text-xs text-blue-700 flex items-center gap-2">
                  <img src="/images/paiements/stripe.svg" alt="Stripe" className="w-14 h-8 object-contain rounded shrink-0"/> {t('payment_stripe_info')}
                </div>
              )}
              {sel.mode === 'paypal' && (
                <div className="mb-5 bg-indigo-50 border border-indigo-100 rounded-xl p-3 text-xs text-indigo-700 flex items-center gap-2">
                  <img src="/images/paiements/paypal.svg" alt="PayPal" className="w-14 h-8 object-contain rounded shrink-0"/> {t('payment_paypal_info')}
                </div>
              )}
              <div className="bg-green-50 rounded-xl p-3 mb-4 text-xs text-green-700">
                🔒 {t('payment_secure')}
              </div>
              <div className="flex gap-3">
                <button onClick={() => setStep(2)} className="flex-1 border border-gray-200 text-gray-500 font-medium py-3 rounded-xl text-sm">← {t('checkout_back')}</button>
                <button onClick={passer} disabled={loading}
                  className="flex-2 flex-1 bg-[#0D2137] text-white font-bold py-3 rounded-xl flex items-center justify-center gap-2 text-sm hover:bg-amber-400 hover:text-gray-900 transition-all disabled:opacity-40">
                  {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <>{aPrixMarche ? '📋 Enregistrer la commande' : <>✅ {t('checkout_confirm')}</>}</>}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Récap sticky */}
        <div className="bg-white rounded-2xl shadow-sm p-5 h-fit sticky top-4">
          <h3 className="font-bold text-[#0D2137] text-sm mb-3 pb-3 border-b border-gray-100">Votre commande</h3>
          <div className="space-y-2 max-h-40 overflow-y-auto mb-3">
            {lignesSel.map(l => (
              <div key={l.key || l.produit.id} className="flex justify-between text-xs">
                <span className="text-gray-500 truncate flex-1">{l.produit.nom} ×{l.quantite}</span>
                <span className="font-semibold text-[#0D2137] ml-2 shrink-0">{(l.prixUnit*l.quantite).toLocaleString()} F</span>
              </div>
            ))}
          </div>
          {/* Coupon fidélité échangé — applicable à cette commande */}
          {avantages.length > 0 && !prixAConfirmerCart && (
            <div className="border-t border-gray-100 pt-3 space-y-1.5">
              <p className="text-[10px] font-bold text-[#0D2137] uppercase tracking-wide">🎁 Mes avantages fidélité</p>
              {avantages.map(a => (
                <button key={a.id} type="button"
                  onClick={() => setAvantageSel(avantageSel === a.id ? null : a.id)}
                  className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl border text-left transition-all
                    ${avantageSel === a.id ? 'border-amber-400 bg-amber-50' : 'border-gray-200 bg-[#F5EFE6] hover:border-amber-300'}`}>
                  <span className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 ${avantageSel === a.id ? 'border-amber-500 bg-amber-500' : 'border-gray-300'}`}/>
                  <span className="flex-1 text-xs font-semibold text-[#0D2137]">{a.nom}</span>
                  {a.expire_at && <span className="text-[9px] text-gray-400">exp. {new Date(a.expire_at).toLocaleDateString('fr-FR')}</span>}
                </button>
              ))}
            </div>
          )}

          <div className="border-t border-gray-100 pt-3 space-y-2 text-sm">
            <div className="flex justify-between text-gray-500">
              <span>Sous-total</span><span>{sousTotal.toLocaleString()} F</span>
            </div>

            {/* Frais livraison avec détail */}
            <div className="flex justify-between text-gray-500">
              <span className="flex items-center gap-1">
                Livraison
                {fraisLoading && <div className="w-3 h-3 border border-gray-300 border-t-[#0D2137] rounded-full animate-spin"/>}
              </span>
              <span className={fraisInfo ? 'text-[#0D2137] font-semibold' : ''}>
                {avActif?.type_avantage === 'livraison'
                  ? <><span className="line-through text-gray-300 mr-1">{fraisLiv.toLocaleString()} F</span><span className="text-green-600 font-bold">Offerte 🎁</span></>
                  : `${fraisLiv.toLocaleString()} F`}
              </span>
            </div>
            {/* Frais de courses au marché */}
            <div className="flex justify-between text-gray-500">
              <span>Courses au marché
                {(fraisInfo?.courses_gratuites_restantes ?? 0) > 0 && (
                  <span className="block text-[9px] text-green-600 font-semibold">
                    {fraisInfo.courses_gratuites_restantes} course{fraisInfo.courses_gratuites_restantes > 1 ? 's' : ''} gratuite{fraisInfo.courses_gratuites_restantes > 1 ? 's' : ''} restante{fraisInfo.courses_gratuites_restantes > 1 ? 's' : ''}
                  </span>
                )}
              </span>
              <span className={fraisCourses === 0 ? 'text-green-600 font-semibold' : 'text-[#0D2137] font-semibold'}>
                {fraisCourses === 0 ? 'Offerts 🎁' : `${fraisCourses.toLocaleString()} F`}
              </span>
            </div>
            {reductionAv > 0 && (
              <div className="flex justify-between text-green-600 font-semibold">
                <span>🎁 {avActif.nom}</span><span>−{reductionAv.toLocaleString()} F</span>
              </div>
            )}

            {/* Facture livraison détaillée — uniquement si le total dépasse le minimum 1 000 F */}
            {fraisInfo && (fraisInfo.frais_total || fraisInfo.frais_fcfa || 0) > 1000 && (
              <div className="border border-blue-100 rounded-xl overflow-hidden">
                <div className="bg-blue-600 px-3 py-1.5 flex items-center justify-between">
                  <span className="text-white text-[10px] font-bold">
                    {fraisInfo.zone_nom || (fraisInfo.message ? 'Livraison — forfait' : 'Livraison')}
                  </span>
                  {fraisInfo.distance_km && (
                    <span className="text-white/70 text-[10px]">{fraisInfo.distance_km} km · {fraisInfo.delai_min}–{fraisInfo.delai_max} min</span>
                  )}
                </div>
                <div className="bg-blue-50 px-3 py-2 space-y-1">
                  {fraisInfo.message && (
                    <p className="text-[9px] text-amber-600 bg-amber-50 rounded px-1.5 py-1">
                      📍 {fraisInfo.message} — localisez l'adresse pour un tarif précis
                    </p>
                  )}
                  <div className="flex justify-between text-[10px] text-gray-500">
                    <span>{fraisInfo.message ? 'Forfait' : 'Prise en charge'}</span>
                    <span>{(fraisInfo.frais_base||0).toLocaleString()} F</span>
                  </div>
                  {fraisInfo.distance_km > 0 && (
                    <div className="flex justify-between text-[10px] text-gray-500">
                      <span>{fraisInfo.distance_km} km × {fraisInfo.prix_par_km} F/km</span>
                      <span>{(fraisInfo.part_distance||0).toLocaleString()} F</span>
                    </div>
                  )}
                  {(fraisInfo.part_poids||0) > 0 && (
                    <div className="flex justify-between text-[10px] text-gray-500">
                      <span>{poidsKg} kg × {fraisInfo.prix_par_kg} F/kg</span>
                      <span>{(fraisInfo.part_poids).toLocaleString()} F</span>
                    </div>
                  )}
                  {(fraisInfo.majoration||0) > 0 && (
                    <div className="flex justify-between text-[10px] text-amber-600">
                      <span className="flex items-center gap-1"><Zap size={8}/> Heure de pointe (+{fraisInfo.majoration_pct}%)</span>
                      <span>+{(fraisInfo.majoration).toLocaleString()} F</span>
                    </div>
                  )}
                  <div className="flex justify-between font-bold text-[#0D2137] text-xs pt-1 border-t border-blue-200">
                    <span>Total livraison</span>
                    <span>{(fraisInfo.frais_total||fraisInfo.frais_fcfa||0).toLocaleString()} F</span>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-between font-bold text-[#0D2137] text-base pt-2 border-t border-gray-100">
              <span>Total</span><span className="text-amber-500">{total.toLocaleString()} F</span>
            </div>
            <div className="text-xs text-amber-600 bg-amber-50 px-2 py-1.5 rounded-lg">⭐ +{points} pts fidélité</div>
          </div>
        </div>
      </div>
    </div>
  )
}
