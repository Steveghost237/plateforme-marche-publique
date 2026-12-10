import { useState } from 'react'
import { Plus, X, Pencil, Check } from 'lucide-react'
import { UNITES } from '../../utils/unites'
import { erreurPrixAchat } from '../../utils/prixAchat'

const VIDELIGNE = { nom:'', unite:'g', type_saisie:'quantite',
                    quantite_defaut:100, quantite_min:0, quantite_max:'',
                    prix_defaut_fcfa:0, prix_min_fcfa:0, prix_max_fcfa:'', est_obligatoire:false }

function toNum(v) { const n = parseFloat(v); return isNaN(n) ? null : n }

// ── Éditeur de lignes d'ingrédients — même structure que la création produit admin
//    (AdminPrix). Utilisé par la suggestion client et la validation admin. ────────
export default function IngredientEditor({ value = [], onChange, showPrixAchat = false }) {
  const [form, setForm] = useState({ ...VIDELIGNE })
  const [editIdx, setEditIdx] = useState(null)
  const [erreur, setErreur] = useState('')

  // Qté/prix défaut → bornes min pré-remplies ; qté max → prix max calculé
  // proportionnellement. Les champs restent modifiables ensuite.
  const set = (k, v) => setForm(f => {
    const next = { ...f, [k]: v }
    if ((next.type_saisie || 'quantite') === 'prix') return next
    const qDef = toNum(next.quantite_defaut) || 0
    const qMax = toNum(next.quantite_max) || 0
    const pDef = parseInt(next.prix_defaut_fcfa) || 0
    if (k === 'quantite_defaut') next.quantite_min = v
    if (k === 'prix_defaut_fcfa') next.prix_min_fcfa = v
    if (['quantite_defaut', 'quantite_max', 'prix_defaut_fcfa'].includes(k)
        && qDef > 0 && qMax > 0 && pDef > 0) {
      next.prix_max_fcfa = Math.round(pDef * qMax / qDef)
    }
    return next
  })

  const ajouter = () => {
    if (!form.nom.trim()) return
    const message = showPrixAchat && erreurPrixAchat(form, true)
    setErreur(message || '')
    if (message) return
    const modePrix = form.type_saisie === 'prix'
    const ing = {
      ...form,
      nom: form.nom.trim(),
      type_saisie: form.type_saisie || 'quantite',
      // Mode « prix » : vendu au prix (ail, tomate…) — quantités figées, ignorées côté client
      unite: modePrix ? 'unite' : form.unite,
      quantite_defaut: modePrix ? 1 : (toNum(form.quantite_defaut) ?? 1),
      quantite_min: modePrix ? 0 : (toNum(form.quantite_min) ?? 0),
      quantite_max: modePrix ? null : toNum(form.quantite_max),
      prix_defaut_fcfa: parseInt(form.prix_defaut_fcfa) || 0,
      prix_min_fcfa: parseInt(form.prix_min_fcfa) || 0,
      prix_max_fcfa: form.prix_max_fcfa === '' || form.prix_max_fcfa == null ? null : parseInt(form.prix_max_fcfa),
    }
    if (editIdx != null) { onChange(value.map((l, i) => i === editIdx ? ing : l)); setEditIdx(null) }
    else                 { onChange([...value, ing]) }
    setForm({ ...VIDELIGNE })
  }
  const editer = (i) => { setForm({ ...VIDELIGNE, ...value[i] }); setEditIdx(i) }
  const retirer = (i) => { onChange(value.filter((_, j) => j !== i)); if (editIdx === i) { setEditIdx(null); setForm({ ...VIDELIGNE }) } }

  return (
    <div className="space-y-2">
      {value.length > 0 && (
        <div className="space-y-1.5">
          {value.map((ing, i) => (
            <div key={i} className={`flex items-center gap-2 rounded-xl px-3 py-2 text-xs ${editIdx === i ? 'bg-purple-100' : 'bg-purple-50'}`}>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-[#0D2137] truncate">
                  {ing.nom}{ing.est_obligatoire && <span className="text-red-400">*</span>}
                </p>
                <p className="text-[10px] text-gray-400 truncate">
                  {ing.type_saisie === 'prix'
                    ? <>💰 prix libre · {ing.prix_min_fcfa ?? 0}–{ing.prix_max_fcfa ?? '∞'} F · défaut {ing.prix_defaut_fcfa ?? 0} F</>
                    : <>{ing.quantite_min ?? 0}–{ing.quantite_max ?? '∞'}{ing.unite} · défaut {ing.quantite_defaut ?? 1}{ing.unite}
                        {' · '}{ing.prix_defaut_fcfa ?? 0} F × qté <span className="text-purple-400">(proportionnel)</span></>}
                </p>
              </div>
              <button type="button" onClick={() => editer(i)} className="p-1 text-purple-400 hover:text-purple-600"><Pencil size={12}/></button>
              <button type="button" onClick={() => retirer(i)} className="p-1 text-red-300 hover:text-red-500"><X size={13}/></button>
            </div>
          ))}
        </div>
      )}

      <div className="border-2 border-dashed border-purple-200 rounded-xl p-3 space-y-2">
        {/* Mode de saisie : quantité (produits mesurables) ou prix libre (vendu au prix au marché) */}
        <div className="grid grid-cols-2 gap-1 bg-gray-100 rounded-lg p-1">
          <button type="button" onClick={() => set('type_saisie', 'quantite')}
            className={`py-1.5 rounded-md text-[11px] font-bold transition-colors ${(form.type_saisie || 'quantite') !== 'prix' ? 'bg-white text-[#0D2137] shadow-sm' : 'text-gray-400'}`}>
            ⚖️ Quantité (g/cl/pcs)
          </button>
          <button type="button" onClick={() => set('type_saisie', 'prix')}
            className={`py-1.5 rounded-md text-[11px] font-bold transition-colors ${form.type_saisie === 'prix' ? 'bg-white text-[#0D2137] shadow-sm' : 'text-gray-400'}`}>
            💰 Prix libre (au marché)
          </button>
        </div>
        {form.type_saisie === 'prix' && (
          <p className="text-[10px] text-amber-600 bg-amber-50 rounded-lg px-2 py-1.5">
            Le client choisira directement le montant — ex : « l'ail de 200 F ». Pas de quantité à saisir.
          </p>
        )}
        <div className="grid grid-cols-3 gap-2">
          <input className="col-span-2 border border-gray-200 rounded-lg px-2 py-1.5 text-xs focus:outline-none focus:border-purple-400"
            placeholder="Nom de l'ingrédient *" value={form.nom} onChange={e => set('nom', e.target.value)}/>
          {form.type_saisie !== 'prix' ? (
            <select className="border border-gray-200 rounded-lg px-2 py-1.5 text-xs bg-white"
              value={form.unite} onChange={e => set('unite', e.target.value)}>
              {UNITES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </select>
          ) : <div className="flex items-center justify-center text-[10px] text-gray-300 font-bold">— sans unité —</div>}
        </div>
        {form.type_saisie !== 'prix' && (
          <div className="grid grid-cols-3 gap-2 text-[10px] text-gray-400 font-bold">
            <div>Qté défaut<input type="number" className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs mt-0.5"
              value={form.quantite_defaut} onChange={e => set('quantite_defaut', e.target.value)}/></div>
            <div>Qté min <span className="text-purple-400">(auto)</span><input type="number" className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs mt-0.5"
              value={form.quantite_min} onChange={e => set('quantite_min', e.target.value)}/></div>
            <div>Qté max<input type="number" className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs mt-0.5"
              value={form.quantite_max ?? ''} onChange={e => set('quantite_max', e.target.value)}/></div>
          </div>
        )}
        <div className="grid grid-cols-3 gap-2 text-[10px] text-gray-400 font-bold">
          <div>Prix défaut F<input type="number" className="w-full border border-amber-300 bg-amber-50 rounded-lg px-2 py-1.5 text-xs mt-0.5"
            value={form.prix_defaut_fcfa} onChange={e => set('prix_defaut_fcfa', e.target.value)}/></div>
          <div>Prix min F <span className="text-purple-400">(auto)</span><input type="number" className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs mt-0.5"
            value={form.prix_min_fcfa} onChange={e => set('prix_min_fcfa', e.target.value)}/></div>
          <div>Prix max F <span className="text-purple-400">(auto)</span><input type="number" className="w-full border border-gray-200 rounded-lg px-2 py-1.5 text-xs mt-0.5"
            value={form.prix_max_fcfa ?? ''} onChange={e => set('prix_max_fcfa', e.target.value)}/></div>
        </div>
        {form.type_saisie !== 'prix' && (
          <p className="text-[10px] text-purple-500">
            Prix proportionnel à la quantité : qté/prix min se pré-remplissent avec les
            valeurs défaut ; prix max = prix défaut × qté max ÷ qté défaut — modifiable.
          </p>
        )}
        {showPrixAchat && (
          <label className="block text-xs text-gray-500">
            Prix incognito par défaut (F) * — obligatoire, privé, ajusté proportionnellement
            <input type="number" min="0" step="1" required placeholder="Obligatoire"
              className="w-full border rounded-lg px-2 py-1.5 mt-1"
              value={form.prix_achat_fcfa ?? ''}
              onChange={e => set('prix_achat_fcfa', e.target.value === '' ? null : Number(e.target.value))}/>
          </label>
        )}
        {erreur && <p role="alert" className="text-xs text-red-600">{erreur}</p>}
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-xs text-gray-500">
            <input type="checkbox" className="w-3.5 h-3.5 accent-purple-600"
              checked={!!form.est_obligatoire} onChange={e => set('est_obligatoire', e.target.checked)}/>
            Obligatoire
          </label>
          <button type="button" onClick={ajouter} disabled={!form.nom.trim()}
            className="px-3 py-1.5 bg-purple-600 hover:bg-purple-700 text-white rounded-lg text-xs font-bold flex items-center gap-1 disabled:opacity-40">
            {editIdx != null ? <><Check size={11}/> Modifier</> : <><Plus size={11}/> Ajouter</>}
          </button>
        </div>
      </div>
    </div>
  )
}
