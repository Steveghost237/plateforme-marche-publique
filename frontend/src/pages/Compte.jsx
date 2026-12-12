import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Package, Star, Bell, MapPin, LogOut, ChevronRight, Check, Clock, Truck, XCircle, Heart, HelpCircle, Settings } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { apiErr } from '../utils/api'
import { useAuth } from '../store'
import { useConfirm } from '../components/common/useConfirm'
import ChangerMotDePasse from '../components/common/ChangerMotDePasse'
import BoutonGPS from '../components/common/BoutonGPS'
import AvatarUpload from '../components/common/AvatarUpload'

const NIVEAUX_INFO = {
  bronze: { emoji:'🥉', label:'Bronze',  color:'text-amber-700 bg-amber-100', min:0,     max:999  },
  argent: { emoji:'🥈', label:'Argent',  color:'text-gray-500 bg-gray-100',   min:1000,  max:4999 },
  or:     { emoji:'🥇', label:'OR',      color:'text-amber-600 bg-amber-50',  min:5000,  max:9999 },
  vip:    { emoji:'👑', label:'VIP',     color:'text-purple-600 bg-purple-50',min:10000, max:null },
}

// ── PROFIL ─────────────────────────────────────────────────────
export function Profil() {
  const { user, logout } = useAuth(s => ({ user:s.user, logout:s.logout }))
  const navigate = useNavigate()
  const [form, setForm] = useState({ nom_complet: user?.nom_complet || '', email: user?.email || '', telephone_secondaire: user?.telephone_secondaire || '' })
  const [loading, setLoading] = useState(false)
  const [fidelite, setFidelite] = useState(null)
  const [editMode, setEditMode] = useState(false)
  const [showMdp, setShowMdp] = useState(false)
  const [nbCommandes, setNbCommandes] = useState(0)
  const [nbAdresses, setNbAdresses] = useState(0)

  useEffect(() => {
    api.get('/fidelite/compte').then(r => setFidelite(r.data)).catch(() => {})
    api.get('/commandes/mes-commandes').then(r => setNbCommandes(r.data?.length || 0)).catch(() => {})
    api.get('/adresses/').then(r => setNbAdresses(r.data?.length || 0)).catch(() => {})
  }, [])

  const save = async () => {
    setLoading(true)
    try {
      await api.put('/auth/me', form)
      toast.success('Profil mis à jour')
      setEditMode(false)
    } catch { toast.error('Erreur') } finally { setLoading(false) }
  }

  const niv = fidelite ? (NIVEAUX_INFO[fidelite.niveau] || NIVEAUX_INFO.bronze) : null
  const initials = user?.nom_complet?.split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2) || '?'

  const MENU_ITEMS = [
    { to:'/commandes',     emoji:'📦', label:'Mes commandes',      sub:`${nbCommandes} commande${nbCommandes > 1 ? 's' : ''} passée${nbCommandes > 1 ? 's' : ''}` },
    { to:'/adresses',      emoji:'📍', label:'Mes adresses',       sub:`${nbAdresses} adresse${nbAdresses > 1 ? 's' : ''} enregistrée${nbAdresses > 1 ? 's' : ''}` },
    { to:'/fidelite',      emoji:'⭐', label:'Programme fidélité', sub: fidelite ? `${fidelite.points_actuels?.toLocaleString()} pts · Niveau ${niv?.label}` : 'Chargement...' },
    { to:'/notifications', emoji:'🔔', label:'Notifications',      sub:'Gérer mes notifications' },
    { to:'/aide',          emoji:'❓', label:'Aide & Support',     sub:'FAQ, nous contacter' },
  ]

  return (
    <div className="min-h-screen bg-[#F5EFE6]">
      {/* Header profil */}
      <div className="bg-gradient-to-br from-[#0D2137] to-[#1B4A7A] px-6 py-8 text-center">
        <AvatarUpload size="lg" className="mx-auto mb-3 inline-block ring-2 ring-amber-400 rounded-full"/>
        <p className="font-serif text-white font-bold text-lg">{user?.nom_complet}</p>
        <p className="text-white/50 text-xs mt-0.5">{user?.telephone}</p>
        {niv && (
          <div className="inline-flex items-center gap-1.5 bg-amber-400 text-gray-900 text-xs font-bold px-3 py-1 rounded-full mt-3">
            <span>{niv.emoji}</span> Niveau {niv.label} · {fidelite.points_actuels?.toLocaleString()} pts
          </div>
        )}
      </div>

      <div className="max-w-lg mx-auto px-4 py-4 space-y-3">
        {/* Infos éditables */}
        {editMode ? (
          <div className="bg-white rounded-2xl shadow-sm p-5 space-y-3">
            <h2 className="font-bold text-[#0D2137] text-sm">Modifier le profil</h2>
            <div>
              <label className="text-xs font-bold text-gray-400 mb-1 block">Nom complet</label>
              <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]" value={form.nom_complet} onChange={e => setForm({...form, nom_complet: e.target.value})}/>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 mb-1 block">Email</label>
              <input type="email" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]" placeholder="exemple@mail.com" value={form.email} onChange={e => setForm({...form, email: e.target.value})}/>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 mb-1 block">Téléphone (non modifiable)</label>
              <input className="w-full border border-gray-100 rounded-xl px-3 py-2.5 text-sm bg-gray-50 text-gray-400" value={user?.telephone} disabled/>
            </div>
            <div>
              <label className="text-xs font-bold text-gray-400 mb-1 block">Second numéro (optionnel)</label>
              <input type="tel" className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]" placeholder="+237 6XX XXX XXX" value={form.telephone_secondaire} onChange={e => setForm({...form, telephone_secondaire: e.target.value})}/>
            </div>
            <div className="flex gap-2">
              <button onClick={save} disabled={loading}
                className="flex-1 bg-[#0D2137] text-white font-bold py-2.5 rounded-xl text-sm hover:bg-amber-400 hover:text-gray-900 transition-all disabled:opacity-40">
                {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin mx-auto"/> : 'Enregistrer'}
              </button>
              <button onClick={() => setEditMode(false)}
                className="flex-1 border border-gray-200 text-gray-500 font-medium py-2.5 rounded-xl text-sm">Annuler</button>
            </div>
          </div>
        ) : (
          <button onClick={() => setEditMode(true)}
            className="w-full bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
            <div className="w-9 h-9 bg-[#F0F4F8] rounded-xl flex items-center justify-center text-sm">✏️</div>
            <div className="flex-1 text-left">
              <p className="font-semibold text-[#0D2137] text-sm">Modifier mon profil</p>
              <p className="text-xs text-gray-400">{user?.nom_complet}</p>
            </div>
            <ChevronRight size={14} className="text-gray-300"/>
          </button>
        )}

        {/* Sécurité — changement de mot de passe */}
        {showMdp ? (
          <div className="bg-white rounded-2xl shadow-sm p-5">
            <div className="flex items-center justify-between mb-3">
              <h2 className="font-bold text-[#0D2137] text-sm">Changer le mot de passe</h2>
              <button onClick={() => setShowMdp(false)} className="text-gray-400 hover:text-gray-600"><XCircle size={18}/></button>
            </div>
            <ChangerMotDePasse/>
          </div>
        ) : (
          <button onClick={() => setShowMdp(true)}
            className="w-full bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
            <div className="w-9 h-9 bg-[#F0F4F8] rounded-xl flex items-center justify-center text-sm">🔒</div>
            <div className="flex-1 text-left">
              <p className="font-semibold text-[#0D2137] text-sm">Changer le mot de passe</p>
              <p className="text-xs text-gray-400">Sécurité du compte</p>
            </div>
            <ChevronRight size={14} className="text-gray-300"/>
          </button>
        )}

        {/* Menu items */}
        <div className="bg-white rounded-2xl shadow-sm overflow-hidden divide-y divide-gray-50">
          {MENU_ITEMS.map(m => (
            <Link key={m.to} to={m.to}
              className="flex items-center gap-3 px-4 py-3.5 hover:bg-gray-50 transition-colors">
              <div className="w-9 h-9 bg-[#F0F4F8] rounded-xl flex items-center justify-center text-base shrink-0">{m.emoji}</div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-[#0D2137] text-sm">{m.label}</p>
                <p className="text-xs text-gray-400 truncate">{m.sub}</p>
              </div>
              <ChevronRight size={14} className="text-gray-300 shrink-0"/>
            </Link>
          ))}
        </div>

        {/* Déconnexion */}
        <button onClick={() => { logout(); navigate('/') }}
          className="w-full bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3 hover:shadow-md transition-shadow">
          <div className="w-9 h-9 bg-red-50 rounded-xl flex items-center justify-center">
            <LogOut size={16} className="text-red-500"/>
          </div>
          <span className="font-semibold text-red-500 text-sm">Se déconnecter</span>
        </button>

        <div className="text-center pb-6">
          <p className="text-xs text-gray-300">MARCHÉ EN LIGNE · © 2026</p>
        </div>
      </div>
    </div>
  )
}

// ── MES COMMANDES ─────────────────────────────────────────────
export function MesCommandes() {
  const [commandes, setCommandes] = useState([])
  const [loading, setLoading]     = useState(true)
  const [page, setPage]           = useState(1)
  const [hasMore, setHasMore]     = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [recherche, setRecherche] = useState('')
  const [filtreStatut, setFiltreStatut] = useState('tous')
  const { isAuth } = useAuth()
  const navigate = useNavigate()

  const charger = async (p = 1, append = false) => {
    try {
      const { data } = await api.get('/commandes/mes-commandes', { params: { page: p } })
      const liste = data || []
      setCommandes(prev => append ? [...prev, ...liste] : liste)
      setHasMore(liste.length === 10)
      setPage(p)
      return liste
    } catch { return [] }
  }

  // Confirme silencieusement les paiements MoMo finalisés hors de l'app
  // (ex : paiement terminé sur la page hébergée NotchPay)
  const confirmerMomoEnAttente = async (liste) => {
    const res = await Promise.all((liste || [])
      .filter(c => c.statut === 'en_attente_paiement')
      .map(c => api.get(`/commandes/${c.id}/statut-paiement-momo`)
        .then(r => ({ id: c.id, ok: r.data?.status === 'complete' })).catch(() => null)))
    const payees = res.filter(r => r?.ok).map(r => r.id)
    if (payees.length) setCommandes(prev => prev.map(c => payees.includes(c.id) ? { ...c, statut: 'payee' } : c))
  }

  useEffect(() => {
    if (!isAuth) { navigate('/connexion'); return }
    charger(1).then(confirmerMomoEnAttente)
      .finally(() => setLoading(false))
  }, [isAuth])

  const chargerPlus = async () => {
    setLoadingMore(true)
    await charger(page + 1, true)
    setLoadingMore(false)
  }

  const { confirm, ConfirmDialog } = useConfirm()

  const annuler = async (id) => {
    if (!await confirm({ titre: 'Annuler la commande ?', message: 'Cette action est définitive : la commande ne pourra plus être payée ni livrée.', confirmLabel: 'Oui, annuler', danger: true })) return
    try {
      await api.post(`/commandes/${id}/annuler`)
      setCommandes(prev => prev.map(c => c.id === id ? {...c, statut:'annulee'} : c))
      toast.success('Commande annulée')
    } catch(err) { toast.error(apiErr(err, 'Impossible d\'annuler')) }
  }

  // ── Reprise du paiement (commande en attente / prix confirmés) ──
  const [payCmd, setPayCmd]     = useState(null)   // commande en cours de paiement
  const [payMode, setPayMode]   = useState('especes')
  const [payTel, setPayTel]     = useState('')
  const [paying, setPaying]     = useState(false)

  const MODES_PAIEMENT = [
    { val:'mtn_mobile_money', label:'MTN Mobile Money',            logo:'/images/paiements/mtn-momo.svg' },
    { val:'orange_money',     label:'Orange Money',                logo:'/images/paiements/orange-money.svg' },
    { val:'stripe',           label:'Carte bancaire (Visa/MC)',    logo:'/images/paiements/stripe.svg' },
    { val:'paypal',           label:'PayPal',                      logo:'/images/paiements/paypal.svg' },
    { val:'especes',          label:'Espèces à la livraison',      emoji:'💵' },
  ]

  const ouvrirPaiement = async (c) => {
    try {
      const { data: det } = await api.get(`/commandes/${c.id}`)
      setPayMode(det.mode_paiement || 'especes')
      setPayTel(det.telephone_paiement || '')
    } catch { setPayMode('especes'); setPayTel('') }
    setPayCmd(c)
  }

  const payer = async () => {
    if (!payCmd) return
    setPaying(true)
    try {
      if (payMode === 'stripe') {
        const { data: r } = await api.post(`/commandes/${payCmd.id}/initier-paiement-stripe`, {
          success_url: `${window.location.origin}/commande/succes?cmd=${payCmd.id}&mode=stripe`,
          cancel_url: `${window.location.origin}/commandes`,
        })
        if (r.checkout_url) { sessionStorage.setItem('pending_order', JSON.stringify({ id: payCmd.id, numero: payCmd.numero, mode: 'stripe' })); window.location.href = r.checkout_url; return }
        throw new Error(r.error || 'Échec initiation Stripe')
      }
      if (payMode === 'paypal') {
        const { data: r } = await api.post(`/commandes/${payCmd.id}/initier-paiement-paypal`, {
          return_url: `${window.location.origin}/commande/succes?cmd=${payCmd.id}&mode=paypal`,
          cancel_url: `${window.location.origin}/commandes`,
        })
        if (r.checkout_url) { sessionStorage.setItem('pending_order', JSON.stringify({ id: payCmd.id, numero: payCmd.numero, mode: 'paypal' })); window.location.href = r.checkout_url; return }
        throw new Error(r.error || 'Échec initiation PayPal')
      }
      if (payMode === 'mtn_mobile_money' || payMode === 'orange_money') {
        const { data: r } = await api.post(`/commandes/${payCmd.id}/initier-paiement`, { telephone_paiement: payTel || undefined })
        if (r.simulation) { await api.post(`/commandes/${payCmd.id}/payer`) }
        else if (r.success) {
          sessionStorage.setItem('pending_order', JSON.stringify({ id: payCmd.id, numero: payCmd.numero, mode: 'momo' }))
          navigate(`/commande/succes?cmd=${payCmd.id}&mode=momo&operator=${r.operator || ''}&tel=${encodeURIComponent(payTel)}`)
          return
        } else throw new Error(r.error || 'Échec initiation Mobile Money')
      } else {
        await api.post(`/commandes/${payCmd.id}/payer`)
      }
      setPayCmd(null)
      const nouveauStatut = payMode === 'especes' ? 'a_encaisser' : 'payee'
      setCommandes(prev => prev.map(c => c.id === payCmd.id ? { ...c, statut: nouveauStatut } : c))
      toast.success('Paiement confirmé !')
    } catch(err) {
      toast.error(err.message || apiErr(err, 'Paiement impossible'))
    } finally { setPaying(false) }
  }

  const STATUT_CONFIG = {
    brouillon:           { label:'Brouillon',   emoji:'📝', bg:'bg-gray-100',  text:'text-gray-600' },
    prix_a_confirmer:    { label:'Prix en cours', emoji:'💰', bg:'bg-purple-50', text:'text-purple-600' },
    en_attente_paiement: { label:'En attente',  emoji:'⏳',  bg:'bg-amber-50', text:'text-amber-600' },
    payee:               { label:'Payée',       emoji:'✅',  bg:'bg-blue-50',  text:'text-blue-600'  },
    a_encaisser:         { label:'À encaisser', emoji:'💵',  bg:'bg-orange-50', text:'text-orange-600' },
    prete:               { label:'Prête',       emoji:'🛍️',  bg:'bg-emerald-50', text:'text-emerald-600' },
    assignee:            { label:'Assignée',    emoji:'🛕',  bg:'bg-blue-50',  text:'text-blue-600'  },
    en_cours_marche:     { label:'Au marché',   emoji:'🛍️',  bg:'bg-blue-50',  text:'text-blue-600'  },
    en_livraison:        { label:'En route',    emoji:'🚀',  bg:'bg-amber-50', text:'text-amber-600' },
    livree:              { label:'Livrée',      emoji:'🎉',  bg:'bg-green-50', text:'text-green-600' },
    annulee:             { label:'Annulée',     emoji:'❌',  bg:'bg-red-50',   text:'text-red-500'   },
  }

  const isActive = (s) => ['payee','a_encaisser','prete','assignee','en_cours_marche','en_livraison'].includes(s)

  const FILTRES = [
    { val:'tous',                label:'Toutes' },
    { val:'en_attente_paiement', label:'⏳ En attente' },
    { val:'prix_a_confirmer',    label:'💰 Prix en cours' },
    { val:'actives',             label:'🚀 En cours' },
    { val:'livree',              label:'🎉 Livrées' },
    { val:'annulee',             label:'❌ Annulées' },
  ]
  const commandesFiltrees = commandes.filter(c => {
    if (recherche && !(c.numero || '').toLowerCase().includes(recherche.toLowerCase())) return false
    if (filtreStatut === 'tous')    return true
    if (filtreStatut === 'actives') return isActive(c.statut)
    return c.statut === filtreStatut
  })

  return (
    <div className="min-h-screen bg-[#F5EFE6]">
      <div className="bg-[#0D2137] px-6 py-5">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <h1 className="font-serif text-white font-bold text-xl">📦 Mes Commandes</h1>
          {ConfirmDialog}
          {payCmd && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
              <div className="absolute inset-0 bg-black/50" onClick={() => !paying && setPayCmd(null)}/>
              <div className="relative bg-white rounded-2xl shadow-xl p-6 w-full max-w-sm">
                <h3 className="font-bold text-[#0D2137] text-base mb-1">💳 Payer {payCmd.numero}</h3>
                <p className="text-xs text-gray-400 mb-4">Total : <span className="font-bold text-amber-500">{payCmd.total_fcfa?.toLocaleString()} F</span></p>
                <div className="space-y-2 mb-4">
                  {MODES_PAIEMENT.map(m => (
                    <button key={m.val} onClick={() => setPayMode(m.val)}
                      className={`w-full text-left px-3 py-2.5 rounded-xl border-2 flex items-center gap-2.5 transition-all text-sm
                        ${payMode === m.val ? 'border-[#0D2137] bg-[#0D2137]/5' : 'border-gray-200 hover:border-[#0D2137]/30'}`}>
                      {m.logo
                        ? <img src={m.logo} alt={m.label} className="w-14 h-8 object-contain rounded shrink-0"/>
                        : <span className="text-lg">{m.emoji}</span>}
                      <span className="font-medium text-[#0D2137] flex-1">{m.label}</span>
                      {payMode === m.val && <Check size={15} className="text-[#0D2137]"/>}
                    </button>
                  ))}
                </div>
                {(payMode === 'mtn_mobile_money' || payMode === 'orange_money') && (
                  <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm mb-4 focus:outline-none focus:border-[#0D2137]"
                    placeholder="Numéro Mobile Money (ex : 6XX XX XX XX)" value={payTel} onChange={e => setPayTel(e.target.value)}/>
                )}
                <div className="flex gap-2">
                  <button onClick={() => setPayCmd(null)} disabled={paying}
                    className="flex-1 border border-gray-200 text-gray-500 font-medium py-2.5 rounded-xl text-sm">Annuler</button>
                  <button onClick={payer} disabled={paying}
                    className="flex-1 bg-[#0D2137] text-white font-bold py-2.5 rounded-xl text-sm flex items-center justify-center gap-2 hover:bg-amber-400 hover:text-gray-900 transition-all disabled:opacity-40">
                    {paying ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : '✅ Payer'}
                  </button>
                </div>
              </div>
            </div>
          )}
          <Link to="/catalogue/menus_ingredients"
            className="text-amber-400 text-xs font-bold hover:text-amber-300 transition-colors">+ Commander</Link>
        </div>
      </div>

      <div className="max-w-lg mx-auto px-4 py-5 pb-24">
        {!loading && commandes.length > 0 && (
          <div className="mb-4 space-y-2.5">
            <input type="search" value={recherche} onChange={e => setRecherche(e.target.value)}
              placeholder="🔍 Rechercher une commande (MKT-00001…)"
              className="w-full bg-white border border-gray-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]"/>
            <div className="flex gap-1.5 overflow-x-auto scrollbar-none pb-1">
              {FILTRES.map(f => (
                <button key={f.val} onClick={() => setFiltreStatut(f.val)}
                  className={`shrink-0 text-[11px] font-bold px-3 py-1.5 rounded-full border transition-all
                    ${filtreStatut === f.val ? 'bg-[#0D2137] text-white border-[#0D2137]' : 'bg-white text-gray-500 border-gray-200 hover:border-[#0D2137]/40'}`}>
                  {f.label}
                </button>
              ))}
            </div>
          </div>
        )}
        {loading ? (
          <div className="space-y-3">{[...Array(3)].map((_,i)=><div key={i} className="bg-white rounded-2xl h-24 animate-pulse"/>)}</div>
        ) : commandes.length === 0 ? (
          <div className="text-center py-20">
            <div className="w-20 h-20 bg-white rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm">
              <Package size={36} className="text-gray-200"/>
            </div>
            <p className="text-gray-400 font-medium mb-4">Aucune commande pour le moment</p>
            <Link to="/catalogue/menus_ingredients"
              className="bg-[#0D2137] text-white font-bold px-6 py-3 rounded-xl text-sm hover:bg-amber-400 hover:text-gray-900 transition-all">
              Commander maintenant
            </Link>
          </div>
        ) : (
          <div className="space-y-3">
            {commandesFiltrees.length === 0 && (
              <p className="text-center text-gray-400 text-sm py-10">Aucune commande ne correspond au filtre.</p>
            )}
            {commandesFiltrees.map(c => {
              const s = STATUT_CONFIG[c.statut] || { label:c.statut, emoji:'🔵', bg:'bg-gray-50', text:'text-gray-500' }
              return (
                <div key={c.id} className="bg-white rounded-2xl shadow-sm overflow-hidden">
                  <div className="px-4 py-3 flex items-center justify-between border-b border-gray-50">
                    <div>
                      <span className="font-bold text-[#0D2137] text-sm">{c.numero}</span>
                      <p className="text-xs text-gray-400 mt-0.5">{new Date(c.created_at).toLocaleDateString('fr-FR', {day:'numeric', month:'short', year:'numeric'})}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`text-xs font-bold px-2.5 py-1 rounded-full ${s.bg} ${s.text}`}>
                        {s.emoji} {s.label}
                      </span>
                    </div>
                  </div>
                  <div className="px-4 py-3 flex items-center justify-between">
                    <div>
                      {c.creneau && <p className="text-xs text-gray-500">⏰ {c.creneau.replace(/_/g,' ')}</p>}
                      {c.points_gagnes > 0 && <p className="text-xs text-amber-500">⭐ +{c.points_gagnes} pts fidélité</p>}
                    </div>
                    <p className="font-bold text-amber-500 text-base">{c.total_fcfa?.toLocaleString()} F</p>
                  </div>
                  <div className="px-4 pb-3 flex gap-2">
                    {c.statut === 'en_attente_paiement' && (
                      <button onClick={() => ouvrirPaiement(c)}
                        className="flex-1 bg-amber-400 text-gray-900 font-bold py-2 rounded-xl text-xs hover:bg-amber-500 transition-all">
                        💳 Payer {c.total_fcfa?.toLocaleString()} F
                      </button>
                    )}
                    {isActive(c.statut) && (
                      <Link to={`/suivi/${c.id}`}
                        className="flex-1 bg-[#0D2137] text-white font-bold py-2 rounded-xl text-xs text-center hover:bg-amber-400 hover:text-gray-900 transition-all">
                        🗺️ Suivre en direct
                      </Link>
                    )}
                    {c.statut === 'livree' && (
                      <Link to={`/sondage/${c.id}`}
                        className="flex-1 bg-amber-50 text-amber-600 font-bold py-2 rounded-xl text-xs text-center border border-amber-200 hover:bg-amber-100 transition-colors">
                        📋 Donner mon avis
                      </Link>
                    )}
                    {!['livree','en_livraison','annulee'].includes(c.statut) && (
                      <button onClick={() => annuler(c.id)}
                        className="text-red-400 text-xs hover:text-red-600 transition-colors px-3">
                        Annuler
                      </button>
                    )}
                  </div>
                </div>
              )
            })}
            {hasMore && !recherche && filtreStatut === 'tous' && (
              <button onClick={chargerPlus} disabled={loadingMore}
                className="w-full bg-white border border-gray-200 text-[#0D2137] font-bold py-3 rounded-xl text-sm hover:border-[#0D2137]/40 transition-all disabled:opacity-40">
                {loadingMore ? 'Chargement…' : `Charger plus de commandes`}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

// ── FIDÉLITÉ ──────────────────────────────────────────────────────
export function Fidelite() {
  const [compte, setCompte] = useState(null)
  const [transactions, setTransactions] = useState([])
  const [recompenses, setRecompenses] = useState([])
  const [avantages, setAvantages]     = useState([])
  const { isAuth } = useAuth()
  const navigate = useNavigate()
  const { confirm, ConfirmDialog } = useConfirm()

  useEffect(() => {
    if (!isAuth) { navigate('/connexion'); return }
    Promise.all([
      api.get('/fidelite/compte'),
      api.get('/fidelite/transactions').catch(() => ({ data: [] })),
      api.get('/fidelite/recompenses').catch(() => ({ data: [] })),
      api.get('/fidelite/avantages').catch(() => ({ data: [] })),
    ]).then(([c, t, r, a]) => {
      setCompte(c.data)
      setTransactions(t.data || [])
      setRecompenses(r.data || [])
      setAvantages(a.data || [])
    }).catch(() => {})
  }, [isAuth])

  const PALIERS = [
    { code:'bronze', emoji:'🥉', label:'Bronze', min:0,     max:999,  color:'text-amber-700', bg:'bg-amber-50', border:'border-amber-200' },
    { code:'argent', emoji:'🥈', label:'Argent', min:1000,  max:4999, color:'text-gray-600',  bg:'bg-gray-100', border:'border-gray-200' },
    { code:'or',     emoji:'🥇', label:'OR',     min:5000,  max:9999, color:'text-amber-600', bg:'bg-amber-50', border:'border-amber-400' },
    { code:'vip',    emoji:'👑', label:'VIP',    min:10000, max:null, color:'text-purple-600',bg:'bg-purple-50',border:'border-purple-300' },
  ]

  const RECOMPENSES_DEFAUT = [
    { emoji:'🎁', nom:'−15% sur votre commande', desc:'Valable 30 jours · Niveau OR', pts:750 },
    { emoji:'🚚', nom:'−20% sur la livraison',    desc:'Sur prochaine commande',     pts:500 },
    { emoji:'🛒', nom:'Produit offert',             desc:'Fruit au choix ≤ 500F',      pts:1000 },
  ]

  if (!compte) return (
    <div className="min-h-screen flex items-center justify-center bg-[#F5EFE6]">
      <div className="w-8 h-8 border-2 border-[#0D2137]/20 border-t-[#0D2137] rounded-full animate-spin"/>
    </div>
  )

  const pts       = compte.points_actuels || 0
  const palierIdx = PALIERS.findIndex(p => p.max === null || pts <= p.max)
  const palierActuel  = PALIERS[Math.max(0, PALIERS.findIndex(p => pts >= p.min && (p.max === null || pts <= p.max)))]
  const prochainPalier = PALIERS.find(p => p.min > pts)
  const progressPct = prochainPalier
    ? Math.min(100, ((pts - palierActuel.min) / (prochainPalier.min - palierActuel.min)) * 100)
    : 100

  const recompsAffichees = recompenses.length > 0 ? recompenses : RECOMPENSES_DEFAUT

  const NIVEAUX_ORDRE = { bronze: 0, argent: 1, or: 2, vip: 3 }
  const echanger = async (r) => {
    if (!r.id) return // récompenses de secours (non en base) non échangeables
    if (!await confirm({ titre: `Échanger ${(r.cout_points || r.pts).toLocaleString()} pts ?`, message: r.nom, confirmLabel: 'Échanger' })) return
    try {
      const { data } = await api.post(`/fidelite/echanger/${r.id}`)
      toast.success(data.message)
      setCompte(c => ({ ...c, points_actuels: data.points_actuels }))
      api.get('/fidelite/transactions').then(t => setTransactions(t.data || [])).catch(() => {})
      api.get('/fidelite/avantages').then(a => setAvantages(a.data || [])).catch(() => {})
    } catch (e) {
      toast.error(apiErr(e, 'Échange impossible'))
    }
  }

  return (
    <div className="min-h-screen bg-[#F5EFE6]">
      {/* Hero */}
      <div className="bg-gradient-to-br from-[#0D2137] to-[#1B4A7A] px-6 pt-6 pb-8 text-center">
        <h1 className="font-serif text-white font-bold text-xl mb-1">Programme Fidélité</h1>
        <div className="font-serif text-amber-400 font-bold text-5xl leading-none my-3">{pts.toLocaleString()}</div>
        <p className="text-white/60 text-xs">points · Niveau {palierActuel?.label} {palierActuel?.emoji}</p>
        {prochainPalier && (
          <div className="mt-4 max-w-xs mx-auto">
            <div className="h-2 bg-white/15 rounded-full overflow-hidden mb-1">
              <div className="h-full bg-amber-400 rounded-full transition-all" style={{width:`${progressPct}%`}}/>
            </div>
            <p className="text-xs text-white/40 text-right">{(prochainPalier.min - pts).toLocaleString()} pts avant {prochainPalier.label} {prochainPalier.emoji}</p>
          </div>
        )}
      </div>

      <div className="max-w-lg mx-auto px-4 py-5 space-y-4">
        {/* Paliers */}
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <h2 className="font-bold text-[#0D2137] text-sm mb-3">Niveaux du programme</h2>
          <div className="grid grid-cols-4 gap-2">
            {PALIERS.map(p => {
              const isActuel = p.code === palierActuel?.code
              return (
                <div key={p.code}
                  className={`flex flex-col items-center gap-1 p-2 rounded-xl border transition-all
                    ${isActuel ? `${p.bg} ${p.border} border-2` : 'border-transparent opacity-50'}`}>
                  <span className="text-xl">{p.emoji}</span>
                  <span className={`text-[10px] font-bold ${isActuel ? p.color : 'text-gray-400'}`}>
                    {p.label} {isActuel ? '←' : ''}
                  </span>
                  <span className="text-[9px] text-gray-400">{p.min >= 1000 ? `${p.min/1000}K` : p.min}+</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Avantages échangés — utilisables au prochain checkout */}
        {avantages.filter(a => a.statut === 'active').length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <h2 className="font-bold text-[#0D2137] text-sm mb-3">🎫 Mes avantages — à utiliser au checkout</h2>
            <div className="space-y-2">
              {avantages.filter(a => a.statut === 'active').map(a => (
                <div key={a.id} className="flex items-center gap-3 p-3 rounded-xl bg-green-50 border border-green-200">
                  <span className="text-2xl shrink-0">🎁</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-[#0D2137] text-xs">{a.nom}</p>
                    {a.expire_at && (
                      <p className="text-gray-400 text-[10px]">Expire le {new Date(a.expire_at).toLocaleDateString('fr-FR')} — sélectionnable à l'étape paiement</p>
                    )}
                  </div>
                  <span className="text-[10px] font-bold text-green-600 bg-green-100 px-2 py-1 rounded-full shrink-0">ACTIF</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Récompenses */}
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <h2 className="font-bold text-[#0D2137] text-sm mb-3">Récompenses disponibles</h2>
          <div className="space-y-2">
            {recompsAffichees.map((r, i) => {
              const cout = r.pts || r.cout_points || 0
              const nivOk = NIVEAUX_ORDRE[compte.niveau || 'bronze'] >= NIVEAUX_ORDRE[r.niveau_requis || 'bronze']
              const canRedeem = r.id && pts >= cout && nivOk
              return (
                <button key={r.id || i} onClick={() => canRedeem && echanger(r)} disabled={!canRedeem}
                  className={`w-full flex items-center gap-3 p-3 rounded-xl text-left transition-all
                    ${canRedeem ? 'bg-[#F5EFE6] hover:bg-amber-100 cursor-pointer' : 'bg-[#F5EFE6] opacity-50 cursor-not-allowed'}`}>
                  <span className="text-2xl shrink-0">{r.emoji || r.icone || '🎁'}</span>
                  <div className="flex-1 min-w-0">
                    <p className="font-bold text-[#0D2137] text-xs">{r.nom}</p>
                    <p className="text-gray-400 text-[10px]">{r.desc || r.description}</p>
                  </div>
                  <div className="text-amber-500 font-bold text-xs shrink-0">
                    {cout.toLocaleString()} pts
                  </div>
                </button>
              )
            })}
          </div>
        </div>

        {/* Transactions */}
        {transactions.length > 0 && (
          <div className="bg-white rounded-2xl shadow-sm p-4">
            <h2 className="font-bold text-[#0D2137] text-sm mb-3">Historique des points</h2>
            <div className="space-y-0 divide-y divide-gray-50">
              {transactions.slice(0,10).map(t => (
                <div key={t.id} className="flex items-center gap-3 py-2.5">
                  <div className={`w-2 h-2 rounded-full shrink-0 ${t.points > 0 ? 'bg-green-400' : 'bg-red-400'}`}/>
                  <div className="flex-1 min-w-0">
                    <p className="text-[#0D2137] text-xs font-medium truncate">{t.description || t.type}</p>
                    <p className="text-gray-400 text-[10px]">{new Date(t.created_at).toLocaleDateString('fr-FR')}</p>
                  </div>
                  <span className={`font-bold text-xs ${t.points > 0 ? 'text-green-500' : 'text-red-400'}`}>
                    {t.points > 0 ? '+' : ''}{t.points} pts
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Règles */}
        <div className="bg-[#0D2137] rounded-2xl p-4">
          <p className="text-amber-400 font-bold text-xs mb-2">Comment gagner des points ?</p>
          <ul className="space-y-1 text-xs text-white/60">
            <li>• 1 point par tranche de 500 FCFA dépensés</li>
            <li>• +50 pts si sondage post-livraison complété</li>
            <li>• Points valables 12 mois</li>
            <li>• Échange possible à tout moment</li>
          </ul>
        </div>

        <div className="pb-4"/>
      </div>
      {ConfirmDialog}
    </div>
  )
}

// ── MES ADRESSES ──────────────────────────────────────────────
export function MesAdresses() {
  const [adresses, setAdresses] = useState([])
  const [loading, setLoading] = useState(true)
  const [showForm, setShowForm] = useState(false)
  const [form, setForm] = useState({ libelle: 'Domicile', quartier: '', ville: 'Yaoundé' })
  const { isAuth } = useAuth()
  const navigate = useNavigate()

  useEffect(() => {
    if (!isAuth) { navigate('/connexion'); return }
    api.get('/adresses/').then(r => setAdresses(r.data)).catch(() => {}).finally(() => setLoading(false))
  }, [isAuth])

  const ajouter = async () => {
    if (!form.quartier.trim()) { toast.error('Veuillez renseigner le quartier'); return }
    try {
      const { data } = await api.post('/adresses/', { ...form, est_par_defaut: adresses.length === 0 })
      setAdresses(a => [...a, data])
      setForm({ libelle: 'Domicile', quartier: '', ville: 'Yaoundé' })
      setShowForm(false)
      toast.success('Adresse ajoutée')
    } catch { toast.error('Erreur lors de l\'ajout') }
  }

  const supprimer = async (id) => {
    try {
      await api.delete(`/adresses/${id}`)
      setAdresses(a => a.filter(x => x.id !== id))
      toast.success('Adresse supprimée')
    } catch { toast.error('Erreur') }
  }

  return (
    <div className="min-h-screen bg-[#F5EFE6]">
      <div className="bg-[#0D2137] px-6 py-5">
        <div className="max-w-lg mx-auto flex items-center justify-between">
          <h1 className="font-serif text-white font-bold text-xl">📍 Mes Adresses</h1>
          <button onClick={() => setShowForm(!showForm)} className="text-amber-400 text-xs font-bold">+ Ajouter</button>
        </div>
      </div>
      <div className="max-w-lg mx-auto px-4 py-5 space-y-3">
        {showForm && (
          <div className="bg-white rounded-2xl shadow-sm p-5 space-y-3">
            <h2 className="font-bold text-[#0D2137] text-sm">Nouvelle adresse</h2>
            <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]"
              placeholder="Libellé (ex: Maison, Bureau)" value={form.libelle} onChange={e => setForm({...form, libelle: e.target.value})}/>
            <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]"
              placeholder="Quartier" value={form.quartier} onChange={e => setForm({...form, quartier: e.target.value})}/>
            <input className="w-full border border-gray-200 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:border-[#0D2137]"
              placeholder="Ville" value={form.ville} onChange={e => setForm({...form, ville: e.target.value})}/>
            <BoutonGPS onCoords={c => setForm(f => ({ ...f, ...c }))}/>
            <div className="flex gap-2">
              <button onClick={ajouter} className="flex-1 bg-[#0D2137] text-white font-bold py-2.5 rounded-xl text-sm hover:bg-amber-400 hover:text-gray-900 transition-all">Ajouter</button>
              <button onClick={() => setShowForm(false)} className="flex-1 border border-gray-200 text-gray-500 font-medium py-2.5 rounded-xl text-sm">Annuler</button>
            </div>
          </div>
        )}
        {loading ? (
          <div className="space-y-3">{[...Array(2)].map((_,i) => <div key={i} className="bg-white rounded-2xl h-16 animate-pulse"/>)}</div>
        ) : adresses.length === 0 && !showForm ? (
          <div className="text-center py-20">
            <MapPin size={40} className="mx-auto text-gray-200 mb-4"/>
            <p className="text-gray-400 font-medium mb-4">Aucune adresse enregistrée</p>
            <button onClick={() => setShowForm(true)} className="bg-[#0D2137] text-white font-bold px-6 py-3 rounded-xl text-sm">Ajouter une adresse</button>
          </div>
        ) : (
          <div className="space-y-2">
            {adresses.map(a => (
              <div key={a.id} className="bg-white rounded-2xl shadow-sm p-4 flex items-center gap-3">
                <div className="w-10 h-10 bg-amber-50 rounded-xl flex items-center justify-center shrink-0">
                  {a.est_par_defaut ? <Star size={18} className="text-amber-500"/> : <MapPin size={18} className="text-gray-400"/>}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="font-semibold text-[#0D2137] text-sm">{a.libelle || a.quartier}
                    {a.latitude != null && <span className="ml-2 text-[9px] font-bold bg-emerald-50 text-emerald-600 px-1.5 py-0.5 rounded-full align-middle">📍 GPS</span>}
                  </p>
                  <p className="text-xs text-gray-400">{a.quartier}, {a.ville}</p>
                </div>
                <button onClick={() => supprimer(a.id)} className="text-red-400 hover:text-red-600 text-xs transition-colors p-1">✕</button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}

// ── AIDE ──────────────────────────────────────────────────────
export function Aide() {
  const FAQ = [
    { q: 'Comment passer une commande ?', a: 'Parcourez le catalogue, ajoutez des produits au panier, puis finalisez votre commande en choisissant un créneau de livraison et un mode de paiement.' },
    { q: 'Quels sont les frais de livraison ?', a: 'Les frais de livraison sont calculés selon la distance et le poids, avec un minimum de 1000 FCFA. Aucune livraison n\'est gratuite.' },
    { q: 'Que sont les frais de courses ?', a: 'Ils couvrent l\'achat de vos produits au marché par nos agents. Vos 3 premières commandes en sont exemptées : vous ne payez que la livraison.' },
    { q: 'Comment fonctionne le programme fidélité ?', a: 'Vous gagnez 1 point par tranche de 500 FCFA dépensés. Accumulez des points pour monter de niveau et débloquer des récompenses.' },
    { q: 'Comment annuler une commande ?', a: 'Vous pouvez annuler une commande tant qu\'elle n\'a pas encore été assignée à un livreur, depuis la page Mes Commandes.' },
    { q: 'Quels modes de paiement acceptez-vous ?', a: 'MTN Mobile Money, Orange Money, et paiement en espèces à la livraison.' },
    { q: 'Dans quelles villes livrez-vous ?', a: 'Nous livrons actuellement à Yaoundé et Douala.' },
  ]
  const [open, setOpen] = useState(null)

  return (
    <div className="min-h-screen bg-[#F5EFE6]">
      <div className="bg-[#0D2137] px-6 py-5">
        <div className="max-w-lg mx-auto">
          <h1 className="font-serif text-white font-bold text-xl">❓ Aide & Support</h1>
        </div>
      </div>
      <div className="max-w-lg mx-auto px-4 py-5 space-y-4">
        <div className="bg-white rounded-2xl shadow-sm p-4">
          <h2 className="font-bold text-[#0D2137] text-sm mb-3">Questions fréquentes</h2>
          <div className="space-y-1 divide-y divide-gray-50">
            {FAQ.map((f, i) => (
              <div key={i}>
                <button onClick={() => setOpen(open === i ? null : i)}
                  className="w-full text-left py-3 flex items-center justify-between gap-2">
                  <span className="text-sm font-medium text-[#0D2137]">{f.q}</span>
                  <ChevronRight size={14} className={`text-gray-300 transition-transform shrink-0 ${open === i ? 'rotate-90' : ''}`}/>
                </button>
                {open === i && <p className="text-xs text-gray-500 pb-3 leading-relaxed">{f.a}</p>}
              </div>
            ))}
          </div>
        </div>
        <div className="bg-white rounded-2xl shadow-sm p-5 text-center">
          <HelpCircle size={32} className="mx-auto text-amber-400 mb-2"/>
          <p className="font-bold text-[#0D2137] text-sm mb-1">Besoin d'aide supplémentaire ?</p>
          <p className="text-xs text-gray-400 mb-3">Notre équipe est disponible 7j/7 de 8h à 20h</p>
          <a href="tel:+237600000000" className="inline-flex items-center gap-2 bg-[#0D2137] text-white font-bold px-5 py-2.5 rounded-xl text-sm hover:bg-amber-400 hover:text-gray-900 transition-all">
            📞 Nous appeler
          </a>
        </div>
      </div>
    </div>
  )
}

// ── NOTIFICATIONS ──────────────────────────────────────────────
export function Notifications() {
  const [notifs, setNotifs] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    api.get('/notifications/').then(r => setNotifs(r.data)).catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  const lireTout = async () => {
    await api.post('/notifications/tout-lire')
    setNotifs(prev => prev.map(n => ({ ...n, lue: true })))
    toast.success('Toutes les notifications marquées comme lues')
  }

  const ICONS = { commande_confirmee:'✅', livreur_assigne:'🛵', commande_livree:'🎉', points_gagnes:'⭐', default:'🔔' }

  return (
    <div className="min-h-screen bg-cream">
      <div className="max-w-3xl mx-auto px-6 py-10">
        <div className="flex justify-between items-center mb-8">
          <h1 className="font-serif text-navy text-4xl">Notifications</h1>
          {notifs.some(n => !n.lue) && (
            <button onClick={lireTout} className="btn-ghost text-sm">Tout marquer comme lu</button>
          )}
        </div>
        {loading ? <div className="space-y-3">{[...Array(5)].map((_,i) => <div key={i} className="card h-16 animate-pulse"/>)}</div>
        : notifs.length === 0 ? (
          <div className="text-center py-20">
            <Bell size={50} className="mx-auto text-gray-200 mb-4"/>
            <p className="text-gray-400">Aucune notification</p>
          </div>
        ) : (
          <div className="space-y-2">
            {notifs.map(n => (
              <div key={n.id} className={`card p-4 flex gap-3 transition-opacity ${n.lue ? 'opacity-60' : ''}`}>
                <div className="w-10 h-10 rounded-xl bg-cream flex items-center justify-center text-lg shrink-0">
                  {ICONS[n.type] || ICONS.default}
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start">
                    <p className={`text-sm ${n.lue ? 'font-normal text-gray-600' : 'font-semibold text-navy'}`}>{n.titre}</p>
                    {!n.lue && <div className="w-2 h-2 rounded-full bg-blue shrink-0 mt-1 ml-2"/>}
                  </div>
                  {n.corps && <p className="text-xs text-gray-400 mt-0.5">{n.corps}</p>}
                  <p className="text-xs text-gray-300 mt-1">{new Date(n.created_at).toLocaleDateString('fr-FR', {day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'})}</p>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
