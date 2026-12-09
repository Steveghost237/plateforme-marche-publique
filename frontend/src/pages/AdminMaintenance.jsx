import { useEffect, useState } from 'react'
import { AlertTriangle, Trash2, RefreshCw, Package, Users, ShieldAlert } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../utils/api'
import { AdminLayout } from './Admin'
import { useConfirm } from '../components/common/useConfirm'

const CIBLES = [
  { key: 'commandes', icon: <Package size={20}/>, titre: 'Commandes',
    desc: 'Toutes les commandes avec leurs lignes, ingrédients, paiements et évaluations. Remet le compteur à MKT-00001, libère les livreurs occupés et remet leurs compteurs de gains à zéro (leurs comptes sont conservés).',
    dependDe: null },
  { key: 'clients', icon: <Users size={20}/>, titre: 'Comptes clients',
    desc: 'Tous les comptes de rôle client hors liste protégée : adresses, paniers, fidélité, favoris et notifications. Leurs suggestions non approuvées partent avec eux ; les approuvées sont conservées (réattribuées à l\'admin).',
    dependDe: 'commandes' },
]

export default function AdminMaintenance() {
  const [apercu, setApercu] = useState(null)
  const [loading, setLoading] = useState(true)
  const [enCours, setEnCours] = useState('')
  const { confirm, ConfirmDialog } = useConfirm()

  const charger = () => {
    setLoading(true)
    api.get('/admin/maintenance/apercu')
      .then(r => setApercu(r.data))
      .catch(e => toast.error(e?.response?.data?.detail || 'Erreur de chargement'))
      .finally(() => setLoading(false))
  }
  useEffect(() => { charger() }, [])

  const purger = async (cible, titre) => {
    const ok = await confirm({
      titre: `Purger ${titre} ?`,
      message: 'Cette suppression est DÉFINITIVE et irréversible. Les statistiques (ventes, bénéfices, gains) seront recalculées sans ces données.',
      confirmLabel: 'Oui, supprimer définitivement',
      danger: true,
    })
    if (!ok) return
    setEnCours(cible)
    try {
      const r = await api.post(`/admin/maintenance/purge/${cible}`)
      const total = Object.values(r.data.supprimes || {}).reduce((a, b) => a + b, 0)
      toast.success(`${total} enregistrement(s) supprimé(s)`)
      charger()
    } catch (e) {
      toast.error(e?.response?.data?.detail || 'Erreur lors de la purge')
    } finally { setEnCours('') }
  }

  const toutPurger = async () => {
    const ok = await confirm({
      titre: 'TOUT PURGER ?',
      message: 'Toutes les commandes et tous les comptes clients seront supprimés DÉFINITIVEMENT. Les livreurs, agents, administrateurs, le catalogue, les témoignages et la configuration sont conservés.',
      confirmLabel: 'Je comprends — tout supprimer',
      danger: true,
    })
    if (ok) purger('tout', 'toutes les données')
  }

  return (
    <AdminLayout>
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 rounded-xl bg-red-50 text-red-600"><ShieldAlert size={22}/></div>
          <div>
            <h1 className="text-xl font-bold text-navy">Maintenance — Zone dangereuse</h1>
            <p className="text-sm text-gray-500">Suppression définitive des données clients de test. Réservé aux administrateurs.</p>
          </div>
          <button onClick={charger} className="ml-auto p-2 rounded-lg hover:bg-gray-100 text-gray-400" title="Actualiser">
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''}/>
          </button>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-sm text-amber-800">
          <p className="font-bold flex items-center gap-2"><AlertTriangle size={16}/> Avant de purger en production</p>
          <ul className="list-disc pl-6 mt-1 space-y-0.5">
            <li>Fais un snapshot/backup de la base (Neon → Branches) — aucun retour en arrière possible.</li>
            <li><strong>Conservés :</strong> livreurs, agents, administrateurs, catalogue (produits, ingrédients), points d'achat, zones, témoignages et paramètres.</li>
            <li>« Comptes clients » exige que les commandes soient purgées d'abord.</li>
          </ul>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {CIBLES.map(c => {
            const n = apercu?.[c.key] ?? 0
            const bloque = c.dependDe && (apercu?.[c.dependDe] ?? 0) > 0
            return (
              <div key={c.key} className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
                <div className="flex items-center gap-3">
                  <div className="p-2 rounded-lg bg-gray-50 text-gray-500">{c.icon}</div>
                  <div className="flex-1">
                    <p className="font-bold text-navy">{c.titre}</p>
                    <p className="text-xs text-gray-400">
                      {loading ? '…' : `${n} enregistrement(s)`}
                      {!loading && c.key === 'clients' && (apercu?.clients_proteges ?? 0) > 0 && (
                        <span className="text-emerald-600 font-semibold"> · {apercu.clients_proteges} protégé(s)</span>
                      )}
                    </p>
                  </div>
                  <button
                    disabled={loading || !!enCours || n === 0 || !!bloque}
                    onClick={() => purger(c.key, c.titre)}
                    title={bloque ? 'Purgez d\'abord les commandes' : ''}
                    className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-red-50 text-red-600 hover:bg-red-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                    <Trash2 size={14}/> {enCours === c.key ? 'Suppression…' : 'Purger'}
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-3 leading-relaxed">{c.desc}</p>
                {bloque && <p className="text-xs text-amber-600 font-semibold mt-2">⚠️ Purgez d'abord les commandes</p>}
              </div>
            )
          })}
        </div>

        <div className="mt-8 rounded-2xl border-2 border-red-200 bg-red-50/50 p-5">
          <p className="font-bold text-red-700 flex items-center gap-2"><AlertTriangle size={18}/> Purge complète avant lancement</p>
          <p className="text-sm text-red-600/80 mt-1">Supprime toutes les commandes puis tous les comptes clients, dans le bon ordre.</p>
          <button
            onClick={toutPurger}
            disabled={loading || !!enCours}
            className="mt-3 flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 disabled:opacity-40 transition-colors">
            <Trash2 size={16}/> {enCours === 'tout' ? 'Purge en cours…' : 'TOUT PURGER'}
          </button>
        </div>
      </div>
      {ConfirmDialog}
    </AdminLayout>
  )
}
