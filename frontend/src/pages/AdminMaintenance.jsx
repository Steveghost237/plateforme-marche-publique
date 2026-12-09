import { useEffect, useRef, useState } from 'react'
import { AlertTriangle, Trash2, RefreshCw, Package, Users, ShieldAlert, Archive, Download, Upload, RotateCcw, Search } from 'lucide-react'
import toast from 'react-hot-toast'
import api from '../utils/api'
import { AdminLayout } from './Admin'
import { useConfirm } from '../components/common/useConfirm'

const CIBLES = [
  { key: 'commandes', icon: <Package size={20}/>, titre: 'Commandes',
    desc: 'Toutes les commandes avec leurs lignes, ingrédients, paiements et évaluations. Remet le compteur à MKT-00001, libère les livreurs occupés et remet leurs compteurs de gains à zéro (leurs comptes sont conservés). Les données partent en corbeille, restaurables.',
    dependDe: null },
  { key: 'clients', icon: <Users size={20}/>, titre: 'Comptes clients',
    desc: 'Tous les comptes de rôle client hors liste protégée : adresses, paniers, fidélité, favoris et notifications. Leurs suggestions non approuvées partent avec eux ; les approuvées sont conservées (réattribuées à l\'admin). Les données partent en corbeille, restaurables.',
    dependDe: 'commandes' },
]

const telechargerJson = async (url, nom) => {
  const r = await api.get(url, { responseType: 'blob' })
  const href = URL.createObjectURL(r.data)
  const a = document.createElement('a')
  a.href = href; a.download = nom; a.click()
  URL.revokeObjectURL(href)
}

export default function AdminMaintenance() {
  const [apercu, setApercu] = useState(null)
  const [loading, setLoading] = useState(true)
  const [enCours, setEnCours] = useState('')
  const { confirm, ConfirmDialog } = useConfirm()

  // Corbeille
  const [corbeille, setCorbeille] = useState(null)
  const [corbLoading, setCorbLoading] = useState(true)
  const [recherche, setRecherche] = useState('')
  const [filtreType, setFiltreType] = useState('')
  const [enCoursCorb, setEnCoursCorb] = useState('')
  const fichierRef = useRef(null)

  const charger = () => {
    setLoading(true)
    api.get('/admin/maintenance/apercu')
      .then(r => setApercu(r.data))
      .catch(e => toast.error(e?.response?.data?.detail || 'Erreur de chargement'))
      .finally(() => setLoading(false))
  }

  const chargerCorbeille = () => {
    setCorbLoading(true)
    const params = new URLSearchParams()
    if (recherche) params.set('q', recherche)
    if (filtreType) params.set('type', filtreType)
    api.get(`/admin/corbeille?${params}`)
      .then(r => setCorbeille(r.data))
      .catch(e => toast.error(e?.response?.data?.detail || 'Erreur corbeille'))
      .finally(() => setCorbLoading(false))
  }

  useEffect(() => { charger(); chargerCorbeille() }, [])
  useEffect(() => { chargerCorbeille() }, [filtreType])

  const purger = async (cible, titre) => {
    const ok = await confirm({
      titre: `Purger ${titre} ?`,
      message: 'Les données seront archivées dans la corbeille (restaurables) puis retirées de l\'application. Les statistiques seront recalculées sans ces données.',
      confirmLabel: 'Oui, purger',
      danger: true,
    })
    if (!ok) return
    setEnCours(cible)
    try {
      const r = await api.post(`/admin/maintenance/purge/${cible}`)
      const total = Object.values(r.data.supprimes || {}).reduce((a, b) => a + b, 0)
      toast.success(`${total} enregistrement(s) archivé(s) en corbeille`)
      charger(); chargerCorbeille()
    } catch (e) {
      toast.error(e?.response?.data?.detail || 'Erreur lors de la purge')
    } finally { setEnCours('') }
  }

  const toutPurger = async () => {
    const ok = await confirm({
      titre: 'TOUT PURGER ?',
      message: 'Toutes les commandes et tous les comptes clients seront archivés en corbeille puis retirés de l\'application. Les livreurs, agents, administrateurs, le catalogue, les témoignages et la configuration sont conservés.',
      confirmLabel: 'Je comprends — tout purger',
      danger: true,
    })
    if (ok) purger('tout', 'toutes les données')
  }

  // ── Corbeille : restaurations / suppressions définitives ─────
  const restaurer = async (id, ref) => {
    const ok = await confirm({
      titre: `Restaurer ${ref} ?`,
      message: 'Les données seront réinsérées dans l\'application. L\'archive reste dans la corbeille comme historique.',
      confirmLabel: 'Restaurer',
    })
    if (!ok) return
    setEnCoursCorb(id)
    try {
      await api.post(`/admin/corbeille/${id}/restaurer`)
      toast.success(`${ref} restauré(e)`)
      charger(); chargerCorbeille()
    } catch (e) {
      toast.error(e?.response?.data?.detail || 'Erreur de restauration')
    } finally { setEnCoursCorb('') }
  }

  const restaurerLot = async (lotId, nb) => {
    const ok = await confirm({
      titre: `Restaurer tout ce lot (${nb} éléments) ?`,
      message: 'Les comptes clients sont restaurés avant les commandes. Les éléments déjà existants sont ignorés.',
      confirmLabel: 'Restaurer le lot',
    })
    if (!ok) return
    setEnCoursCorb(lotId)
    try {
      const r = await api.post(`/admin/corbeille/lot/${lotId}/restaurer`)
      const errs = r.data.erreurs?.length || 0
      toast.success(`${r.data.restaurees.length} restauré(s)${errs ? ` · ${errs} ignoré(s)` : ''}`)
      charger(); chargerCorbeille()
    } catch (e) {
      toast.error(e?.response?.data?.detail || 'Erreur de restauration')
    } finally { setEnCoursCorb('') }
  }

  const supprimerDefinitif = async (id, ref) => {
    const ok = await confirm({
      titre: `Supprimer DÉFINITIVEMENT ${ref} ?`,
      message: 'L\'archive et ses données seront effacées pour de bon — aucune restauration possible après.',
      confirmLabel: 'Supprimer définitivement',
      danger: true,
    })
    if (!ok) return
    setEnCoursCorb(id)
    try {
      await api.delete(`/admin/corbeille/${id}`)
      toast.success('Archive supprimée définitivement')
      chargerCorbeille()
    } catch (e) {
      toast.error(e?.response?.data?.detail || 'Erreur')
    } finally { setEnCoursCorb('') }
  }

  const viderCorbeille = async () => {
    const ok = await confirm({
      titre: 'Vider toute la corbeille ?',
      message: 'TOUTES les archives seront supprimées définitivement — aucune restauration possible ensuite. Pensez à exporter avant.',
      confirmLabel: 'Vider définitivement',
      danger: true,
    })
    if (!ok) return
    try {
      const r = await api.delete('/admin/corbeille')
      toast.success(`${r.data.supprimees} archive(s) supprimée(s)`)
      chargerCorbeille()
    } catch (e) {
      toast.error(e?.response?.data?.detail || 'Erreur')
    }
  }

  // ── Export / Import ──────────────────────────────────────────
  const exporter = async (source) => {
    const urls = {
      'backup-complet': '/admin/export/complet',
      'corbeille': '/admin/corbeille/export',
      'production': '/admin/export',
    }
    try {
      await telechargerJson(urls[source], `comebuy-${source}-${new Date().toISOString().slice(0, 10)}.json`)
      toast.success('Export téléchargé')
    } catch { toast.error('Erreur lors de l\'export') }
  }

  const importer = async (e) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    const ok = await confirm({
      titre: `Importer « ${f.name} » ?`,
      message: 'Sauvegarde complète : les lignes manquantes seront insérées (fusion — rien d\'existant n\'est écrasé). Export corbeille : les entrées arriveront dans la corbeille comme nouveau lot.',
      confirmLabel: 'Importer',
    })
    if (!ok) return
    const fd = new FormData()
    fd.append('fichier', f)
    try {
      const r = await api.post('/admin/corbeille/import', fd)
      toast.success(r.data.mode === 'fusion'
        ? `Fusion : ${r.data.inseres} insérée(s), ${r.data.ignores} déjà présente(s)`
        : `${r.data.importees} entrée(s) importée(s) en corbeille`)
      charger(); chargerCorbeille()
    } catch (err) {
      toast.error(err?.response?.data?.detail || 'Fichier invalide')
    }
  }

  // Grouper les entrées par lot pour l'affichage
  const parLot = (corbeille?.entrees || []).reduce((acc, e) => {
    (acc[e.lot_id] = acc[e.lot_id] || []).push(e)
    return acc
  }, {})

  return (
    <AdminLayout>
      <div className="max-w-4xl mx-auto">
        <div className="flex items-center gap-3 mb-6">
          <div className="p-2.5 rounded-xl bg-red-50 text-red-600"><ShieldAlert size={22}/></div>
          <div>
            <h1 className="text-xl font-bold text-navy">Maintenance — Zone dangereuse</h1>
            <p className="text-sm text-gray-500">Purge des données, corbeille et sauvegardes. Réservé aux administrateurs.</p>
          </div>
          <button onClick={() => { charger(); chargerCorbeille() }} className="ml-auto p-2 rounded-lg hover:bg-gray-100 text-gray-400" title="Actualiser">
            <RefreshCw size={16} className={loading ? 'animate-spin' : ''}/>
          </button>
        </div>

        {/* ── Sauvegarde ─────────────────────────────── */}
        <div className="bg-white rounded-2xl border border-gray-100 shadow-sm p-5 mb-6">
          <p className="font-bold text-navy flex items-center gap-2 mb-1"><Archive size={17}/> Sauvegarde des données</p>
          <p className="text-xs text-gray-500 mb-3">Exporte en JSON réimportable, ou importe une sauvegarde. La sauvegarde complète couvre toutes les tables (anti-sinistre) — le fichier contient les données sensibles, à conserver en lieu sûr.</p>
          <div className="flex flex-wrap gap-2">
            <button onClick={() => exporter('backup-complet')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-navy text-white hover:bg-navy/90 transition-colors">
              <Download size={13}/> Exporter TOUTES les données
            </button>
            <button onClick={() => exporter('production')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-blue-50 text-blue-600 hover:bg-blue-100 transition-colors">
              <Download size={13}/> Export commandes + clients
            </button>
            <button onClick={() => exporter('corbeille')}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-indigo-50 text-indigo-600 hover:bg-indigo-100 transition-colors">
              <Download size={13}/> Exporter la corbeille
            </button>
            <button onClick={() => fichierRef.current?.click()}
              className="flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-emerald-50 text-emerald-600 hover:bg-emerald-100 transition-colors">
              <Upload size={13}/> Importer un fichier
            </button>
            <input ref={fichierRef} type="file" accept=".json,application/json" className="hidden" onChange={importer}/>
          </div>
        </div>

        <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 mb-6 text-sm text-amber-800">
          <p className="font-bold flex items-center gap-2"><AlertTriangle size={16}/> Comment fonctionne la purge</p>
          <ul className="list-disc pl-6 mt-1 space-y-0.5">
            <li>Les données purgées sont <strong>archivées dans la corbeille</strong> ci-dessous : recherche, restauration unitaire ou par lot.</li>
            <li>Seule la corbeille permet une suppression définitive — pensez à exporter avant de la vider.</li>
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
                    <Trash2 size={14}/> {enCours === c.key ? 'Purge…' : 'Purger'}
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
          <p className="text-sm text-red-600/80 mt-1">Archive puis retire toutes les commandes puis tous les comptes clients, dans le bon ordre.</p>
          <button
            onClick={toutPurger}
            disabled={loading || !!enCours}
            className="mt-3 flex items-center gap-2 px-5 py-2.5 rounded-xl bg-red-600 text-white font-bold text-sm hover:bg-red-700 disabled:opacity-40 transition-colors">
            <Trash2 size={16}/> {enCours === 'tout' ? 'Purge en cours…' : 'TOUT PURGER'}
          </button>
        </div>

        {/* ── Corbeille ──────────────────────────────── */}
        <div className="mt-8 bg-white rounded-2xl border border-gray-100 shadow-sm p-5">
          <div className="flex flex-wrap items-center gap-3 mb-4">
            <div className="flex-1">
              <p className="font-bold text-navy flex items-center gap-2"><Archive size={17}/> Corbeille</p>
              <p className="text-xs text-gray-400">Historique des purges et imports — recherchez, restaurez, ou supprimez définitivement.</p>
            </div>
            <div className="relative">
              <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-300"/>
              <input value={recherche} onChange={e => setRecherche(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && chargerCorbeille()}
                placeholder="N° commande ou téléphone…"
                className="pl-7 pr-3 py-1.5 border border-gray-200 rounded-lg text-xs w-52 focus:outline-none focus:ring-2 focus:ring-amber-300"/>
            </div>
            <select value={filtreType} onChange={e => setFiltreType(e.target.value)}
              className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white">
              <option value="">Tous types</option>
              <option value="commande">Commandes</option>
              <option value="client">Clients</option>
            </select>
            <button onClick={chargerCorbeille} className="p-1.5 rounded-lg hover:bg-gray-100 text-gray-400" title="Rechercher">
              <Search size={14}/>
            </button>
            {(corbeille?.entrees?.length ?? 0) > 0 && (
              <button onClick={viderCorbeille}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-red-50 text-red-600 hover:bg-red-100 transition-colors">
                <Trash2 size={12}/> Vider
              </button>
            )}
          </div>

          {corbLoading ? (
            <p className="text-center py-8 text-gray-400 text-sm">Chargement…</p>
          ) : !corbeille?.entrees?.length ? (
            <p className="text-center py-8 text-gray-400 text-sm italic">Corbeille vide — les purges et imports apparaîtront ici.</p>
          ) : (
            <div className="space-y-4">
              {Object.entries(parLot).map(([lotId, entrees]) => (
                <div key={lotId} className="border border-gray-100 rounded-xl overflow-hidden">
                  <div className="bg-gray-50 px-4 py-2 flex items-center justify-between">
                    <p className="text-[11px] text-gray-500">
                      Lot du {entrees[0].created_at ? new Date(entrees[0].created_at).toLocaleString('fr-FR') : '—'} · {entrees.length} élément(s)
                    </p>
                    <button onClick={() => restaurerLot(lotId, entrees.length)} disabled={!!enCoursCorb}
                      className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-emerald-50 text-emerald-600 hover:bg-emerald-100 disabled:opacity-40 transition-colors">
                      <RotateCcw size={11}/> {enCoursCorb === lotId ? 'Restauration…' : 'Restaurer le lot'}
                    </button>
                  </div>
                  <div className="divide-y divide-gray-50">
                    {entrees.map(e => (
                      <div key={e.id} className="px-4 py-2.5 flex items-center gap-3">
                        <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0 ${e.type === 'commande' ? 'bg-blue-50 text-blue-600' : 'bg-purple-50 text-purple-600'}`}>
                          {e.type === 'commande' ? 'Commande' : 'Client'}
                        </span>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold text-navy truncate">{e.reference}</p>
                          <p className="text-[10px] text-gray-400">
                            {e.type === 'commande'
                              ? `${e.resume?.client || '—'} · ${(e.resume?.total_fcfa ?? 0).toLocaleString()} F · ${e.resume?.nb_articles ?? 0} article(s) · ${e.resume?.statut || '—'}`
                              : `${e.resume?.nom_complet || '—'} · ${e.resume?.nb_adresses ?? 0} adresse(s)`}
                          </p>
                        </div>
                        {e.restauree && <span className="text-[10px] text-emerald-600 font-semibold shrink-0">✓ restaurée</span>}
                        <button onClick={() => restaurer(e.id, e.reference)} disabled={!!enCoursCorb}
                          className="p-1.5 rounded-lg bg-emerald-50 text-emerald-600 hover:bg-emerald-100 disabled:opacity-40 transition-colors" title="Restaurer">
                          <RotateCcw size={13}/>
                        </button>
                        <button onClick={() => supprimerDefinitif(e.id, e.reference)} disabled={!!enCoursCorb}
                          className="p-1.5 rounded-lg bg-red-50 text-red-500 hover:bg-red-100 disabled:opacity-40 transition-colors" title="Supprimer définitivement">
                          <Trash2 size={13}/>
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
      {ConfirmDialog}
    </AdminLayout>
  )
}
