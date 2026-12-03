import { useEffect, useState } from 'react'
import { Search, Users, UserCheck, UserX, ChevronLeft, ChevronRight, Eye, X, Shield, ShieldOff, Mail, Phone, Calendar } from 'lucide-react'
import api from '../utils/api'
import { AdminLayout } from './Admin'
import { useConfirm } from '../components/common/useConfirm'
import Avatar from '../components/common/Avatar'
import { useAuth } from '../store'

const ROLE_TABS = [
  { val: '',           label: 'Tous' },
  { val: 'client',     label: 'Clients' },
  { val: 'livreur',    label: 'Livreurs' },
  { val: 'agent',      label: 'Agents',        adminOnly: true },
  { val: 'admin',      label: 'Administrateurs', adminOnly: true },
]

const ROLE_BADGE = {
  client: 'bg-blue-50 text-blue-600', livreur: 'bg-amber-50 text-amber-700',
  agent: 'bg-green-50 text-green-600', admin: 'bg-purple-50 text-purple-600',
  super_admin: 'bg-purple-50 text-purple-600',
}
const ROLE_LABEL = { client: 'Client', livreur: 'Livreur', agent: 'Agent', admin: 'Admin', super_admin: 'Super Admin' }

export default function AdminClients() {
  const { user } = useAuth()
  const isAdmin = ['admin', 'super_admin'].includes(user?.role)
  const [data, setData] = useState({ total: 0, users: [] })
  const [search, setSearch] = useState('')
  const [filtreRole, setFiltreRole] = useState('client')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [detail, setDetail] = useState(null)
  const [fidelite, setFidelite] = useState(null)
  const [fidLoading, setFidLoading] = useState(false)
  const [erreur, setErreur] = useState('')

  const fetchClients = () => {
    setLoading(true)
    setErreur('')
    const params = { page }
    if (filtreRole) params.role = filtreRole
    if (search) params.q = search
    api.get('/admin/utilisateurs', { params })
      .then(r => setData(r.data))
      .catch(e => setErreur(e?.response?.data?.detail || 'Erreur de chargement des utilisateurs'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { fetchClients() }, [page, filtreRole])
  useEffect(() => { const t = setTimeout(() => { setPage(1); fetchClients() }, 300); return () => clearTimeout(t) }, [search])

  const filtered = data.users

  const { confirm, ConfirmDialog } = useConfirm()

  const ouvrirDetail = (u) => {
    setDetail(u)
    setFidelite(null)
    if (u.role === 'client') {
      setFidLoading(true)
      api.get(`/admin/utilisateurs/${u.id}/fidelite`)
        .then(r => setFidelite(r.data))
        .catch(() => setFidelite(null))
        .finally(() => setFidLoading(false))
    }
  }

  const toggleStatut = async (userId, currentStatut) => {
    const newStatut = currentStatut === 'actif' ? 'suspendu' : 'actif'
    if (!await confirm({
      titre: newStatut === 'suspendu' ? 'Suspendre ce client ?' : 'Réactiver ce client ?',
      message: newStatut === 'suspendu' ? "Le client ne pourra plus utiliser son compte." : "Le client retrouvera l'accès à son compte.",
      confirmLabel: newStatut === 'suspendu' ? 'Suspendre' : 'Réactiver',
      danger: newStatut === 'suspendu',
    })) return
    try {
      await api.put(`/admin/utilisateurs/${userId}/statut`, { statut: newStatut })
      fetchClients()
      if (detail) setDetail(prev => prev ? { ...prev, statut: newStatut } : null)
    } catch (e) {
      setErreur(e?.response?.data?.detail || 'Erreur lors du changement de statut')
    }
  }

  // Stats
  const total = data.total
  const actifs = data.users.filter(u => u.statut === 'actif').length
  const suspendus = data.users.filter(u => u.statut === 'suspendu').length
  const enAttente = data.users.filter(u => u.statut === 'en_attente').length

  return (
    <AdminLayout title="Gestion des Utilisateurs">
      {ConfirmDialog}
      {erreur && (
        <div className="bg-red-50 border border-red-200 text-red-700 rounded-xl px-4 py-3 mb-4 text-sm flex justify-between items-center">
          {erreur}
          <button onClick={() => setErreur('')} className="text-red-400 hover:text-red-600 font-bold ml-4">&times;</button>
        </div>
      )}
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 mb-6">
        {[
          { label: 'Total affichés', val: total, icon: <Users size={18} />, color: 'bg-navy/10 text-navy' },
          { label: 'Actifs', val: actifs, icon: <UserCheck size={18} />, color: 'bg-green-50 text-green-600' },
          { label: 'Suspendus', val: suspendus, icon: <UserX size={18} />, color: 'bg-red-50 text-red-600' },
          { label: 'En attente', val: enAttente, icon: <Shield size={18} />, color: 'bg-yellow-50 text-yellow-600' },
        ].map(s => (
          <div key={s.label} className="bg-white rounded-2xl p-4 shadow-sm">
            <div className={`w-9 h-9 rounded-xl flex items-center justify-center mb-2 ${s.color}`}>{s.icon}</div>
            <div className="font-bold text-navy text-xl">{s.val}</div>
            <div className="text-gray-400 text-xs">{s.label}</div>
          </div>
        ))}
      </div>

      {/* Filtres rôle + Recherche */}
      <div className="bg-white rounded-2xl shadow-sm mb-6 p-4">
        <div className="flex flex-col lg:flex-row gap-4 items-start lg:items-center justify-between">
          <div className="flex flex-wrap gap-2">
            {ROLE_TABS.filter(t => !t.adminOnly || isAdmin).map(t => (
              <button key={t.val} onClick={() => { setFiltreRole(t.val); setPage(1) }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors
                  ${filtreRole === t.val ? 'bg-navy text-white' : 'bg-gray-100 text-gray-500 hover:bg-gray-200'}`}>
                {t.label}
              </button>
            ))}
          </div>
          <div className="relative w-full lg:w-80">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
            <input type="text" placeholder="Rechercher par nom, téléphone ou email..."
              className="input pl-9 !py-2 !text-xs" value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      {/* Tableau */}
      <div className="bg-white rounded-2xl shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="bg-gray-50 text-gray-500 text-xs uppercase">
              <tr>
                {['Utilisateur', 'Rôle', 'Téléphone', 'Email', 'Statut', 'Inscrit le', 'Actions'].map(h => (
                  <th key={h} className="px-5 py-3 text-left font-semibold">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-50">
              {loading ? (
                <tr><td colSpan={7} className="text-center py-10 text-gray-400">Chargement...</td></tr>
              ) : filtered.length === 0 ? (
                <tr><td colSpan={7} className="text-center py-10 text-gray-400">Aucun utilisateur trouvé</td></tr>
              ) : filtered.map(u => (
                <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-3">
                      <Avatar user={u} size="sm" bg="bg-navy/10" text="text-navy"/>
                      <span className="font-semibold text-navy">{u.nom_complet}</span>
                    </div>
                  </td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full ${ROLE_BADGE[u.role] || 'bg-gray-100 text-gray-500'}`}>
                      {ROLE_LABEL[u.role] || u.role}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-gray-600">{u.telephone}</td>
                  <td className="px-5 py-3 text-gray-400 text-xs">{u.email || '—'}</td>
                  <td className="px-5 py-3">
                    <span className={`text-xs font-semibold px-2.5 py-1 rounded-full
                      ${u.statut === 'actif' ? 'bg-green-50 text-green-600' :
                        u.statut === 'suspendu' ? 'bg-red-50 text-red-600' :
                        'bg-yellow-50 text-yellow-600'}`}>
                      {u.statut}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-gray-400 text-xs">
                    {new Date(u.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'short', year: 'numeric' })}
                  </td>
                  <td className="px-5 py-3">
                    <div className="flex items-center gap-1">
                      <button onClick={() => ouvrirDetail(u)}
                        className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-navy transition-colors" title="Détails">
                        <Eye size={15} />
                      </button>
                      <button onClick={() => toggleStatut(u.id, u.statut)}
                        className={`p-1.5 rounded-lg transition-colors ${u.statut === 'actif'
                          ? 'hover:bg-red-50 text-gray-400 hover:text-red-600'
                          : 'hover:bg-green-50 text-gray-400 hover:text-green-600'}`}
                        title={u.statut === 'actif' ? 'Suspendre' : 'Activer'}>
                        {u.statut === 'actif' ? <UserX size={15} /> : <UserCheck size={15} />}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        <div className="flex items-center justify-between px-5 py-3 border-t border-gray-100">
          <span className="text-xs text-gray-400">Page {page} · {filtered.length} affiché(s) sur {total}</span>
          <div className="flex items-center gap-2">
            <button onClick={() => setPage(p => Math.max(1, p - 1))} disabled={page === 1}
              className="p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-30 transition-colors">
              <ChevronLeft size={16} />
            </button>
            <span className="text-xs font-semibold text-navy">Page {page}</span>
            <button onClick={() => setPage(p => p + 1)} disabled={data.users.length < 20}
              className="p-1.5 rounded-lg hover:bg-gray-100 disabled:opacity-30 transition-colors">
              <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* ── MODAL DÉTAIL ─────────── */}
      {detail && (
        <div className="fixed inset-0 bg-black/40 z-50 flex items-center justify-center p-4" onClick={() => setDetail(null)}>
          <div className="bg-white rounded-2xl shadow-xl w-full max-w-md max-h-[90vh] overflow-y-auto" onClick={e => e.stopPropagation()}>
            <div className="flex items-center justify-between p-5 border-b border-gray-100">
              <h2 className="font-serif text-navy text-xl">Profil Client</h2>
              <button onClick={() => setDetail(null)} className="p-1 rounded-lg hover:bg-gray-100"><X size={18} /></button>
            </div>
            <div className="p-5">
              {/* Avatar + nom */}
              <div className="flex items-center gap-4 mb-5">
                <Avatar user={detail} size="lg" bg="bg-navy/10" text="text-navy"/>
                <div>
                  <h3 className="font-bold text-navy text-lg">{detail.nom_complet}</h3>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded-full
                    ${detail.statut === 'actif' ? 'bg-green-50 text-green-600' :
                      detail.statut === 'suspendu' ? 'bg-red-50 text-red-600' :
                      'bg-yellow-50 text-yellow-600'}`}>
                    {detail.statut}
                  </span>
                </div>
              </div>

              {/* Infos */}
              <div className="space-y-3 mb-5">
                <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                  <Phone size={16} className="text-gray-400" />
                  <div>
                    <div className="text-gray-400 text-xs">Téléphone</div>
                    <div className="font-medium text-navy text-sm">{detail.telephone}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                  <Mail size={16} className="text-gray-400" />
                  <div>
                    <div className="text-gray-400 text-xs">Email</div>
                    <div className="font-medium text-navy text-sm">{detail.email || 'Non renseigné'}</div>
                  </div>
                </div>
                <div className="flex items-center gap-3 p-3 bg-gray-50 rounded-xl">
                  <Calendar size={16} className="text-gray-400" />
                  <div>
                    <div className="text-gray-400 text-xs">Inscrit le</div>
                    <div className="font-medium text-navy text-sm">
                      {new Date(detail.created_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}
                    </div>
                  </div>
                </div>
              </div>

              {/* Fidélité client */}
              {detail.role === 'client' && (
                <div className="mb-5">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-sm">⭐</span>
                    <h4 className="font-bold text-navy text-sm">Programme fidélité</h4>
                  </div>
                  {fidLoading ? (
                    <div className="text-center py-3 text-xs text-gray-400">Chargement…</div>
                  ) : fidelite ? (
                    <div className="space-y-2">
                      <div className="flex items-center gap-3 p-3 bg-amber-50 border border-amber-100 rounded-xl">
                        <div className="flex-1">
                          <div className="text-amber-600 text-xs">Solde</div>
                          <div className="font-bold text-navy text-sm">{(fidelite.points_actuels || 0).toLocaleString()} pts
                            <span className="ml-2 text-[10px] font-semibold uppercase px-1.5 py-0.5 rounded-full bg-white border border-amber-200 text-amber-600">{fidelite.niveau}</span>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-amber-600 text-xs">Total cumulé</div>
                          <div className="font-medium text-gray-500 text-xs">{(fidelite.points_totaux || 0).toLocaleString()} pts</div>
                        </div>
                      </div>
                      {fidelite.avantages?.length > 0 && (
                        <div className="p-3 bg-gray-50 rounded-xl">
                          <div className="text-gray-400 text-xs font-bold mb-1.5">Avantages ({fidelite.avantages.length})</div>
                          <div className="space-y-1 max-h-28 overflow-y-auto">
                            {fidelite.avantages.map((av, i) => (
                              <div key={i} className="flex justify-between items-center text-xs">
                                <span className="text-gray-600 truncate flex-1">🎁 {av.nom}
                                  {av.commande_numero && <span className="text-gray-400"> → {av.commande_numero}</span>}
                                </span>
                                <span className={`ml-2 shrink-0 px-1.5 py-0.5 rounded-full text-[10px] font-semibold
                                  ${av.statut === 'active' ? 'bg-green-100 text-green-700' :
                                    av.statut === 'utilisee' ? 'bg-blue-100 text-blue-700' : 'bg-gray-200 text-gray-500'}`}>
                                  {av.statut === 'active' ? 'actif' : av.statut === 'utilisee' ? 'utilisé' : 'expiré'}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                      {fidelite.transactions?.length > 0 && (
                        <div className="p-3 bg-gray-50 rounded-xl">
                          <div className="text-gray-400 text-xs font-bold mb-1.5">Dernières transactions</div>
                          <div className="space-y-1 max-h-28 overflow-y-auto">
                            {fidelite.transactions.map((t, i) => (
                              <div key={i} className="flex justify-between text-xs">
                                <span className="text-gray-600 truncate flex-1">{t.description || t.type}</span>
                                <span className={`ml-2 shrink-0 font-semibold ${t.points >= 0 ? 'text-green-600' : 'text-red-500'}`}>
                                  {t.points >= 0 ? '+' : ''}{t.points}
                                </span>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-center py-2 text-xs text-gray-400">Aucune donnée fidélité</div>
                  )}
                </div>
              )}

              {/* Actions */}
              <button onClick={() => { toggleStatut(detail.id, detail.statut); setDetail(null) }}
                className={`w-full flex items-center justify-center gap-2 py-2.5 rounded-xl text-sm font-semibold transition-colors
                  ${detail.statut === 'actif'
                    ? 'bg-red-50 text-red-600 hover:bg-red-100'
                    : 'bg-green-50 text-green-600 hover:bg-green-100'}`}>
                {detail.statut === 'actif'
                  ? <><UserX size={16} /> Suspendre ce client</>
                  : <><UserCheck size={16} /> Activer ce client</>}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminLayout>
  )
}
