import { useEffect, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import api from '../../utils/api'
import { useAuth } from '../../store'

const montant = valeur => valeur == null ? '—' : `${valeur.toLocaleString('fr-FR')} F`
const dateLabel = valeur => valeur.length === 7 ? valeur.split('-').reverse().join('/') : valeur.slice(5).split('-').reverse().join('/')

function Courbe({ serie }) {
  const [actif, setActif] = useState(null)
  const valeurs = serie.flatMap(j => [j.benefice, j.brut])
  const min = Math.min(0, ...valeurs)
  const max = Math.max(1, ...valeurs)
  const x = i => 65 + i * 680 / Math.max(serie.length - 1, 1)
  const y = valeur => 190 - (valeur - min) * 155 / (max - min)
  const selection = serie[actif] || serie[serie.length - 1]
  return <div>
    <h3 className="font-semibold text-navy mb-2">Évolution du bénéfice</h3>
    <div className="flex gap-4 text-xs mb-2"><span className="text-emerald-700">Vert : après réductions</span><span className="text-blue-600">Bleu : marge articles</span></div>
    <svg viewBox="0 0 780 230" className="w-full" role="img" aria-label="Évolution de la marge articles et du bénéfice après réductions en FCFA">
      {[min, (min + max) / 2, max].map((v, i) => <g key={i}>
        <line x1="65" x2="745" y1={y(v)} y2={y(v)} stroke="#e5e7eb"/>
        <text x="58" y={y(v) + 4} textAnchor="end" fontSize="10" fill="#6b7280">{Math.round(v).toLocaleString('fr-FR')}</text>
      </g>)}
      <line x1="65" x2="745" y1={y(0)} y2={y(0)} stroke="#9ca3af"/>
      {['brut', 'benefice'].map((cle, index) => <polyline key={cle} fill="none" stroke={index ? '#059669' : '#2563eb'} strokeWidth="2.5"
        points={serie.map((j, i) => `${x(i)},${y(j[cle])}`).join(' ')}/>)}
      {serie.map((j, i) => <circle key={j.date} cx={x(i)} cy={y(j.benefice)} r="5" fill="#059669"
        tabIndex="0" onMouseEnter={() => setActif(i)} onFocus={() => setActif(i)} aria-label={`${j.date} : ${montant(j.benefice)}`}>
        <title>{j.date} : {montant(j.benefice)} après réductions · {j.commandes} commande(s){j.inconnues ? `, dont ${j.inconnues} à bénéfice 0 (prix incognito absent)` : ''}</title>
      </circle>)}
      {serie.filter((_, i) => i === 0 || i === serie.length - 1 || i % Math.max(1, Math.ceil(serie.length / 6)) === 0).map(j => <text
        key={j.date} x={x(serie.indexOf(j))} y="216" textAnchor="middle" fontSize="10" fill="#6b7280">{dateLabel(j.date)}</text>)}
    </svg>
    {selection && <p className="text-xs text-gray-500">{selection.date} : {montant(selection.benefice)} après réductions · {selection.commandes} commande(s){selection.inconnues ? `, dont ${selection.inconnues} à bénéfice 0 (prix incognito absent)` : ''}.</p>}
  </div>
}

function Classement({ titre, lignes }) {
  const max = Math.max(1, ...lignes.map(l => Math.abs(l.benefice)))
  return <div className="bg-white rounded-2xl p-5 shadow-sm border border-gray-100">
    <h3 className="font-semibold text-navy mb-1">{titre}</h3>
    <p className="text-xs text-gray-400 mb-4">Marge articles avant réductions · 10 premières contributions</p>
    {!lignes.length ? <p className="text-sm text-gray-400">Aucune donnée calculable sur cette période.</p> :
      <div className="space-y-3">{lignes.slice(0, 10).map((l, i) => <div key={i}>
        <div className="flex justify-between gap-3 text-sm"><span className="truncate">{l.nom}</span><span className={`font-bold whitespace-nowrap ${l.benefice < 0 ? 'text-red-600' : 'text-emerald-700'}`}>{montant(l.benefice)}</span></div>
        <div className="h-2 rounded-full bg-gray-100 my-1"><div className={`h-2 rounded-full ${l.benefice < 0 ? 'bg-red-400' : 'bg-emerald-500'}`} style={{width:`${Math.abs(l.benefice) / max * 100}%`}}/></div>
        <p className="text-[11px] text-gray-400">Vente {montant(l.ventes)} − achat {montant(l.couts)}</p>
      </div>)}</div>}
  </div>
}

export default function BeneficesPanel(props) {
  const role = useAuth(state => state.user?.role)
  return ['admin', 'super_admin'].includes(role) ? <BeneficesContenu {...props}/> : null
}

function BeneficesContenu({ detaille = false }) {
  const [jours, setJours] = useState(30)
  const [data, setData] = useState(null)
  const [erreur, setErreur] = useState('')
  const [loading, setLoading] = useState(false)
  const [actualisation, setActualisation] = useState(0)
  const [maj, setMaj] = useState(null)

  useEffect(() => {
    const controller = new AbortController()
    let charge = false
    setData(null)
    const charger = async () => {
      if (charge) return
      charge = true
      setLoading(true)
      try {
        const reponse = await api.get(`/admin/stats/benefices?jours=${jours}`, {signal:controller.signal})
        if (!controller.signal.aborted) {
          setData(reponse.data)
          setErreur('')
          setMaj(new Date())
        }
      } catch {
        if (!controller.signal.aborted) setErreur('Impossible de charger les bénéfices. Réessayez ; les chiffres éventuellement affichés ne sont plus à jour.')
      } finally {
        charge = false
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    charger()
    const timer = setInterval(charger, 60000)
    return () => { controller.abort(); clearInterval(timer) }
  }, [jours, actualisation])

  const c = data?.courant
  return <section className="mb-8 space-y-4" aria-label="Analyse des bénéfices">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h2 className="font-serif text-navy text-xl">Bénéfices de l’application</h2><p className="text-xs text-gray-400">Commandes livrées · dates au Cameroun · actualisation automatique 60 s{maj && ` · ${maj.toLocaleTimeString('fr-FR')}`}</p></div>
      <div className="flex items-center gap-3">
        <select aria-label="Période des bénéfices" className="border rounded-lg bg-white p-2 text-sm" value={jours} onChange={e => setJours(Number(e.target.value))}>
          <option value={7}>7 derniers jours</option><option value={30}>30 derniers jours</option><option value={90}>90 derniers jours</option><option value={365}>365 derniers jours</option>
        </select>
        <button type="button" disabled={loading} onClick={() => setActualisation(v => v + 1)} className="text-navy p-2 disabled:opacity-40" aria-label="Actualiser les bénéfices"><RefreshCw size={17} className={loading ? 'animate-spin' : ''}/></button>
      </div>
    </div>
    {erreur && <p role="alert" className="bg-red-50 text-red-700 p-3 rounded-xl text-sm">{erreur}</p>}
    {!data && loading && <p className="text-gray-400 text-sm">Chargement des bénéfices…</p>}
    {data && <>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          ['Bénéfice après réductions', c.commandes ? montant(c.benefice) : '—', 'Livraison hors marge'],
          ['Marge sur les articles', c.commandes ? montant(c.brut) : '—', 'Avant réductions'],
          ['Coût des achats marché', c.commandes ? montant(c.couts) : '—', 'Coûts figés à la commande'],
          ['Taux de marge après réductions', c.taux_marge == null ? '—' : `${c.taux_marge.toLocaleString('fr-FR')} %`, 'Bénéfice / ventes articles'],
          ['Bénéfice moyen par commande', montant(c.moyenne), `${c.commandes} commande(s)`],
          ['Réductions financées', c.commandes ? montant(c.reductions) : '—', 'Déduites du bénéfice'],
          ['Écart avec la période précédente', c.commandes && data.precedent.commandes ? montant(data.variation) : '—', data.variation_pct == null ? 'Comparaison en FCFA si disponible' : `${data.variation_pct > 0 ? '+' : ''}${data.variation_pct} %`],
          ['Bénéfice prévisionnel en cours', data.prevision.commandes ? montant(data.prevision.benefice) : '—', `${data.prevision.commandes} commande(s)${data.prevision.inconnues ? `, dont ${data.prevision.inconnues} à bénéfice 0` : ''} · tous âges`],
        ].map(([titre, valeur, sousTitre]) => <div key={titre} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
          <p className="text-xs text-gray-500">{titre}</p><p className="text-xl font-bold text-navy my-2">{valeur}</p><p className="text-[11px] text-gray-400">{sousTitre}</p>
        </div>)}
      </div>
      <div className={`rounded-xl p-3 text-xs ${c.inconnues ? 'bg-amber-50 text-amber-800' : 'bg-blue-50 text-blue-800'}`}>
        Du {data.debut} au {data.fin} : {c.commandes} commande(s) livrée(s) comptée(s){c.inconnues ? ` ; ${c.inconnues} avec prix incognito non renseigné — leur bénéfice est compté à 0 F` : ''}.
        {' '}Période précédente : {data.precedent.commandes} commande(s){data.precedent.inconnues ? `, dont ${data.precedent.inconnues} à bénéfice 0` : ''}.
        {' '}Les totaux et les courbes portent sur toutes les commandes livrées ; un prix incognito absent compte le produit à bénéfice 0. Hors frais de paiement et autres charges : ce n’est pas un résultat net comptable.
      </div>
      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm"><Courbe serie={data.serie}/></div>
        <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <h3 className="font-semibold text-navy mb-4">De la vente au bénéfice</h3>
          <div className="space-y-4">{[['Vente des articles', c.ventes, 'bg-blue-500'], ['Achats au marché', c.couts, 'bg-amber-500'], ['Réductions', c.reductions, 'bg-purple-400'], ['Bénéfice après réductions', c.benefice, c.benefice < 0 ? 'bg-red-500' : 'bg-emerald-500']].map(([nom, valeur, couleur]) => <div key={nom}>
            <div className="flex justify-between text-sm mb-1"><span>{nom}</span><strong>{c.commandes ? montant(valeur) : '—'}</strong></div>
            <div className="h-3 bg-gray-100 rounded-full"><div className={`h-3 rounded-full ${couleur}`} style={{width:`${Math.abs(valeur) / Math.max(1, c.ventes, c.couts, c.reductions, Math.abs(c.benefice)) * 100}%`}}/></div>
          </div>)}</div>
          <p className="text-xs text-gray-400 mt-4">Ventes − achats − réductions = bénéfice. Les pertes sont conservées et affichées en rouge.</p>
        </div>
      </div>
      {detaille && <>
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4"><Classement titre="Contribution des produits et menus" lignes={data.produits}/><Classement titre="Contribution des ingrédients" lignes={data.ingredients}/></div>
        <p className="text-xs text-gray-500">Les ingrédients détaillent les menus : ne pas additionner ces deux classements. Les réductions de commande ne sont pas réparties par article.</p>
        <details className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
          <summary className="cursor-pointer font-semibold text-navy">Détail par période et contrôle des calculs</summary>
          <div className="overflow-x-auto mt-4"><table className="w-full text-xs text-right"><thead><tr>{['Période', 'Calculées / livrées', 'Ventes', 'Achats', 'Marge articles', 'Réductions', 'Bénéfice'].map(h => <th key={h} className="p-2 whitespace-nowrap">{h}</th>)}</tr></thead>
            <tbody>{data.serie.map(j => <tr key={j.date} className="border-t border-gray-100"><td className="p-2 whitespace-nowrap">{j.date}</td><td className="p-2">{j.commandes}{j.inconnues ? ` (${j.inconnues} à 0 F)` : ''}</td>{['ventes', 'couts', 'brut', 'reductions', 'benefice'].map(cle => <td key={cle} className={`p-2 whitespace-nowrap ${j[cle] < 0 ? 'text-red-600' : ''}`}>{montant(j[cle])}</td>)}</tr>)}</tbody>
          </table></div>
        </details>
      </>}
    </>}
  </section>
}
