import { useEffect, useState } from 'react'
import { Truck } from 'lucide-react'
import api from '../../utils/api'
import { useAuth } from '../../store'

const MOIS_FR = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin', 'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.']
const labelMois = (mois) => {
  const [y, m] = mois.split('-').map(Number)
  return `${MOIS_FR[m - 1]} ${String(y).slice(2)}`
}
const montant = v => `${(v || 0).toLocaleString('fr-FR')} F`

export default function FraisCoursesPanel() {
  const role = useAuth(state => state.user?.role)
  return ['admin', 'super_admin'].includes(role) ? <Contenu/> : null
}

function Contenu() {
  const [data, setData] = useState(null)
  const [erreur, setErreur] = useState('')

  useEffect(() => {
    api.get('/admin/stats/frais-courses')
      .then(r => { setData(r.data); setErreur('') })
      .catch(() => setErreur('Impossible de charger les frais de courses.'))
  }, [])

  const maxMois = data ? Math.max(1, ...data.serie.map(s => s.total)) : 1
  return <section className="mb-8 space-y-4" aria-label="Frais de courses au marché">
    <div>
      <h2 className="font-serif text-navy text-xl">Frais de courses au marché</h2>
      <p className="text-xs text-gray-400">Revenu ComeBuy distinct des marges articles et des frais de livraison (reversés aux livreurs) · commandes payées</p>
    </div>
    {erreur && <p role="alert" className="bg-red-50 text-red-700 p-3 rounded-xl text-sm">{erreur}</p>}
    {!data && !erreur && <p className="text-gray-400 text-sm">Chargement…</p>}
    {data && <>
      <div className="grid grid-cols-2 xl:grid-cols-4 gap-3">
        {[
          ['Frais de courses encaissés', montant(data.total), 'Toutes périodes confondues'],
          ['Ce mois-ci', montant(data.mois_courant), 'Commandes payées du mois'],
          ['Commandes facturées', data.nb_facturees.toLocaleString('fr-FR'), 'Frais de courses > 0 F'],
          ['Courses offertes', data.nb_gratuites.toLocaleString('fr-FR'), 'Premières commandes gratuites'],
        ].map(([titre, valeur, sousTitre]) => <div key={titre} className="bg-white rounded-2xl border border-gray-100 p-4 shadow-sm">
          <p className="text-xs text-gray-500">{titre}</p><p className="text-xl font-bold text-navy my-2">{valeur}</p><p className="text-[11px] text-gray-400">{sousTitre}</p>
        </div>)}
      </div>
      <div className="bg-white rounded-2xl border border-gray-100 p-5 shadow-sm">
        <h3 className="font-semibold text-navy mb-4 flex items-center gap-2"><Truck size={16}/> Encaissements mensuels — 6 derniers mois</h3>
        <div className="flex items-end gap-2 h-40 mb-2">
          {[...data.serie].reverse().map(s => {
            const pct = (s.total / maxMois) * 100
            return <div key={s.mois} className="flex-1 flex flex-col items-center gap-1"
              title={`${labelMois(s.mois)} : ${montant(s.total)} — ${s.nb_facturees} facturée(s), ${s.nb_gratuites} offerte(s)`}>
              <div className={`text-[10px] font-semibold ${s.total > 0 ? 'text-[#0D2137]' : 'text-transparent'}`}>
                {s.total > 0 ? `${(s.total / 1000).toFixed(s.total % 1000 === 0 ? 0 : 1)}k` : '·'}
              </div>
              <div className={`w-full rounded-t-lg transition-all duration-500 min-h-[3px] ${s.total > 0 ? 'bg-gradient-to-t from-amber-500 to-amber-300' : 'bg-gray-100'}`}
                style={{ height: s.total > 0 ? `${Math.max(pct, 4)}%` : '3px' }}/>
            </div>
          })}
        </div>
        <div className="flex gap-2">
          {[...data.serie].reverse().map(s => <div key={s.mois} className="flex-1 text-center text-[10px] text-gray-500 font-medium">{labelMois(s.mois)}</div>)}
        </div>
      </div>
    </>}
  </section>
}
