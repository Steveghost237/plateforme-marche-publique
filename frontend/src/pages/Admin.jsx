import { useEffect, useState, useCallback } from 'react'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { LayoutDashboard, Package, Users, Bike, TrendingUp, ShoppingBag, CheckCircle, XCircle, Clock, LogOut, Lightbulb, DollarSign, Truck, Camera, Activity, RefreshCw, ArrowUpRight, AlertCircle, UserCog, ShieldCheck, Store, ChevronLeft, ChevronRight, Menu, AlertTriangle } from 'lucide-react'
import api from '../utils/api'
import { useAuth } from '../store'
import BoutonLangue from '../components/common/BoutonLangue'
import AvatarUpload from '../components/common/AvatarUpload'
import BeneficesPanel from '../components/common/BeneficesPanel'

const MENU = [
  { to:'/admin',                 icon:<LayoutDashboard size={16}/>, label:'Dashboard',      group:'principal' },
  { to:'/admin/commandes',       icon:<Package size={16}/>,         label:'Commandes',      group:'principal' },
  { to:'/admin/livreurs',        icon:<Bike size={16}/>,            label:'Livreurs',       group:'principal' },
  { to:'/admin/clients',         icon:<Users size={16}/>,           label:'Clients',        group:'principal' },
  { to:'/admin/stats',           icon:<TrendingUp size={16}/>,      label:'Statistiques',   group:'principal' },
  { to:'/admin/monitoring',      icon:<Activity size={16}/>,        label:'Monitoring',     group:'principal',  badge:'live' },
  { to:'/admin/suggestions',     icon:<Lightbulb size={16}/>,       label:'Suggestions',    group:'catalogue',  badge:'new' },
  { to:'/admin/prix',            icon:<DollarSign size={16}/>,      label:'Gestion Prix',   group:'catalogue' },
  { to:'/admin/images',          icon:<Camera size={16}/>,          label:'Photos Produits',group:'catalogue' },
  { to:'/admin/livraison',       icon:<Truck size={16}/>,           label:'Livraison',      group:'catalogue' },
  { to:'/admin/points-achat',    icon:<Store size={16}/>,           label:'Points d\'achat', group:'equipe',    adminOnly:true },
  { to:'/admin/agents',          icon:<UserCog size={16}/>,         label:'Agents commerciaux', group:'equipe', adminOnly:true },
  { to:'/admin/administrateurs', icon:<ShieldCheck size={16}/>,     label:'Administrateurs',   group:'equipe', adminOnly:true },
  { to:'/admin/maintenance',     icon:<AlertTriangle size={16}/>,   label:'Maintenance',       group:'equipe', adminOnly:true },
]

const GROUP_LABEL = { catalogue:'Catalogue', equipe:'Équipe & marchés' }

export function AdminLayout({ children, title }) {
  const { pathname } = useLocation()
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [collapsed, setCollapsed] = useState(false)

  const isAdmin = ['admin','super_admin'].includes(user?.role)

  useEffect(() => {
    if (user && !['admin','super_admin','agent'].includes(user?.role)) navigate('/')
  }, [user])

  // Bloquer l'accès direct aux pages admin-only pour un agent (URL tapée à la main)
  const adminOnlyPaths = ['/admin/agents', '/admin/administrateurs', '/admin/points-achat', '/admin/maintenance']
  useEffect(() => {
    if (user?.role === 'agent' && adminOnlyPaths.some(p => pathname.startsWith(p))) navigate('/admin')
  }, [user, pathname])

  const menu = MENU.filter(m => !m.adminOnly || isAdmin)

  return (
    <div className="min-h-screen bg-gray-50 flex">
      {/* Sidebar */}
      <aside
        className={`${collapsed ? 'w-16' : 'w-56'} bg-navy min-h-screen shrink-0 flex flex-col transition-all duration-300`}
        onMouseEnter={() => setCollapsed(false)}
        onMouseLeave={() => setCollapsed(true)}
      >
        <div className="p-5 border-b border-white/10 flex items-center justify-between">
          {!collapsed && (
            <div>
              <div className="font-serif text-white text-lg font-bold">MARCHÉ·CM</div>
              <div className="text-amber text-xs font-semibold">{user?.role === 'agent' ? 'Espace Agent' : 'Administration'}</div>
            </div>
          )}
          <button onClick={() => setCollapsed(!collapsed)} className="text-white/60 hover:text-white p-1 rounded hover:bg-white/10 transition-colors">
            {collapsed ? <Menu size={20}/> : <ChevronLeft size={20}/>}
          </button>
        </div>
        <nav className={`p-3 flex-1 space-y-1 ${collapsed ? 'items-center' : ''}`}>
          {menu.map((m, i) => {
            const isActive = pathname === m.to || (m.to !== '/admin' && pathname.startsWith(m.to))
            const prevGroup = i > 0 ? menu[i-1].group : m.group
            const showSep   = i > 0 && m.group !== prevGroup
            return (
              <div key={m.to}>
                {showSep && !collapsed && (
                  <div className="pt-2 pb-1 px-3">
                    <p className="text-white/25 text-[9px] font-bold uppercase tracking-widest">{GROUP_LABEL[m.group] || m.group}</p>
                  </div>
                )}
                <Link to={m.to}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-sm transition-colors
                    ${isActive ? 'bg-white/15 text-white font-semibold' : 'text-white/60 hover:text-white hover:bg-white/10'}
                    ${collapsed ? 'justify-center p-2.5' : ''}`}>
                  {m.icon}
                  {!collapsed && <span className="flex-1">{m.label}</span>}
                  {m.badge === 'live' && !collapsed ? (
                    <span className="flex items-center gap-1 text-[9px] font-bold bg-green-500/20 text-green-400 px-1.5 py-0.5 rounded-full">
                      <span className="w-1.5 h-1.5 bg-green-400 rounded-full animate-pulse"/>live
                    </span>
                  ) : m.badge && !collapsed && <span className="text-[9px] font-bold bg-amber-400 text-gray-900 px-1.5 py-0.5 rounded-full">{m.badge}</span>}
                </Link>
              </div>
            )
          })}
        </nav>
        <div className={`p-3 border-t border-white/10 ${collapsed ? 'flex-col items-center' : ''}`}>
          <AvatarUpload size="xs"/>
          {!collapsed && (
            <div className="flex-1 min-w-0 mt-2">
              <p className="text-white text-xs font-medium truncate">{user?.nom_complet}</p>
              <p className="text-white/40 text-[10px]">{user?.role}</p>
            </div>
          )}
          <button onClick={() => { logout(); navigate('/') }}
            className={`flex items-center gap-2 text-white/40 hover:text-white text-xs transition-colors mt-1 ${collapsed ? 'justify-center p-2' : 'px-3 py-2 w-full'}`}>
            <LogOut size={14}/>{!collapsed && ' Déconnexion'}
          </button>
        </div>
      </aside>

      {/* Main */}
      <main className="flex-1 p-8 overflow-auto">
        <h1 className="font-serif text-navy text-3xl mb-6">{title}</h1>
        {children}
      </main>
    </div>
  )
}

// ── DASHBOARD ────────────────────────────────────────────────
export function AdminDashboard() {
  const [stats, setStats] = useState(null)
  const [commandes, setCommandes] = useState([])
  const [lastRefresh, setLastRefresh] = useState(new Date())
  const [refreshing, setRefreshing] = useState(false)

  const loadData = useCallback(async () => {
    setRefreshing(true)
    await Promise.all([
      api.get('/admin/dashboard').then(r => setStats(r.data)).catch(() => {}),
      api.get('/admin/commandes').then(r => setCommandes(r.data)).catch(() => {}),
    ])
    setLastRefresh(new Date())
    setRefreshing(false)
  }, [])

  useEffect(() => {
    loadData()
    const timer = setInterval(loadData, 60000)
    return () => clearInterval(timer)
  }, [loadData])

  const STATUT_COLOR = {
    livree:              'text-green-700 bg-green-50',
    payee:               'text-blue-700 bg-blue-50',
    prete:               'text-emerald-700 bg-emerald-50',
    en_livraison:        'text-cyan-700 bg-cyan-50',
    assignee:            'text-indigo-700 bg-indigo-50',
    en_cours_marche:     'text-orange-700 bg-orange-50',
    annulee:             'text-red-600 bg-red-50',
    brouillon:           'text-gray-500 bg-gray-100',
    en_attente_paiement: 'text-yellow-700 bg-yellow-50',
    en_attente:          'text-yellow-700 bg-yellow-50',
  }

  const STATUT_LABEL = {
    livree:'Livrée', payee:'Confirmée', prete:'Prête', en_livraison:'En livraison',
    assignee:'Assignée', en_cours_marche:'Au marché', annulee:'Annulée',
    brouillon:'Brouillon', en_attente_paiement:'En attente paiement',
    en_attente:'En attente',
  }

  const urgentes = commandes.filter(c => c.statut === 'payee').length

  return (
    <AdminLayout title="Dashboard">
      {/* Header refresh */}
      <div className="flex items-center justify-between mb-6">
        <p className="text-gray-400 text-xs">Dernière mise à jour : {lastRefresh.toLocaleTimeString('fr-FR')} · actualisation auto 60s</p>
        <button onClick={loadData} disabled={refreshing}
          className="flex items-center gap-1.5 text-xs text-navy hover:text-blue transition-colors disabled:opacity-50">
          <RefreshCw size={13} className={refreshing ? 'animate-spin' : ''}/>
          Actualiser
        </button>
      </div>

      {/* Alerte commandes urgentes */}
      {urgentes > 0 && (
        <div className="flex items-center gap-3 bg-amber/10 border border-amber/30 text-amber-800 rounded-xl px-4 py-3 mb-6 text-sm">
          <AlertCircle size={16} className="text-amber shrink-0"/>
          <span><strong>{urgentes}</strong> commande{urgentes > 1 ? 's' : ''} payée{urgentes > 1 ? 's' : ''} en attente d'assignation livreur</span>
          <Link to="/admin/commandes?statut=payee" className="ml-auto text-xs font-semibold underline">Traiter</Link>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-8">
        {[
          { label:"Commandes aujourd'hui", val:stats?.commandes_aujourd_hui ?? '—', icon:<ShoppingBag size={18}/>, color:'bg-blue-50 text-blue-600', sub: 'total du jour' },
          { label:"En livraison",           val:stats?.en_cours_livraison ?? '—',   icon:<Bike size={18}/>,         color:'bg-amber-50 text-amber-600', sub: 'en cours maintenant' },
          { label:"Livrées aujourd'hui",   val:stats?.livrees_aujourd_hui ?? '—',   icon:<CheckCircle size={18}/>,  color:'bg-green-50 text-green-600', sub: 'confirmées livrées' },
          { label:'CA du jour',             val: stats?.ca_aujourd_hui != null ? `${stats.ca_aujourd_hui.toLocaleString()} F` : '—', icon:<TrendingUp size={18}/>, color:'bg-navy/10 text-navy', sub: 'FCFA encaissés' },
        ].map(k => (
          <div key={k.label} className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100 hover:shadow-md transition-shadow">
            <div className={`w-10 h-10 rounded-xl flex items-center justify-center mb-3 ${k.color}`}>{k.icon}</div>
            <div className="font-bold text-navy text-2xl">{k.val}</div>
            <div className="text-gray-500 text-xs font-medium mt-0.5">{k.label}</div>
            <div className="text-gray-300 text-[10px] mt-0.5">{k.sub}</div>
          </div>
        ))}
      </div>

      <BeneficesPanel/>

      {/* Commandes récentes */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="p-5 border-b border-gray-100 flex justify-between items-center">
          <h2 className="font-semibold text-navy">Commandes récentes</h2>
          <Link to="/admin/commandes" className="text-blue text-sm hover:underline">Voir toutes</Link>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
              <tr>
                {['Numéro','Client','Montant','Statut','Date'].map(h => (
                  <th key={h} className="px-5 py-3 text-left font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {commandes.slice(0, 10).map(c => (
                <tr key={c.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3 font-bold text-navy">{c.numero}</td>
                  <td className="px-5 py-3 text-gray-600">{c.client_nom}</td>
                  <td className="px-5 py-3 font-semibold text-amber">{c.total_fcfa?.toLocaleString()} F</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold px-2 py-1 rounded-full ${STATUT_COLOR[c.statut] || 'bg-gray-100 text-gray-500'}`}>
                      {STATUT_LABEL[c.statut] || c.statut}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-xs">
                    {c.created_at ? new Date(c.created_at).toLocaleDateString('fr-FR') : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {commandes.length === 0 && (
          <div className="text-center py-16 text-gray-300">
            <ShoppingBag size={40} className="mx-auto mb-3 opacity-40"/>
            <p className="text-sm">Aucune commande pour le moment</p>
          </div>
        )}
        </div>
      </div>
    </AdminLayout>
  )
}

