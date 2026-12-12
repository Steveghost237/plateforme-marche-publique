import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { Phone, Lock, Eye, EyeOff, ArrowRight, Check, KeyRound, Mail } from 'lucide-react'
import toast from 'react-hot-toast'
import api, { apiErr } from '../utils/api'
import { useAuth } from '../store'
import { useT } from '../store/langStore'
import { isValidCameroonPhone, normalizeCameroonPhone, getPasswordStrength } from '../utils/format'
import PasswordStrength from '../components/common/PasswordStrength'

// ── CONNEXION ─────────────────────────────────────────────────
export function Connexion() {
  const t = useT()
  const [form, setForm] = useState({ telephone: '', mot_de_passe: '' })
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const { setAuth } = useAuth()
  const navigate = useNavigate()

  const submit = async e => {
    e.preventDefault()
    if (!isValidCameroonPhone(form.telephone)) {
      toast.error('Numéro camerounais invalide (ex: +237 6XX XXX XXX)'); return
    }
    setLoading(true)
    try {
      const { data } = await api.post('/auth/connexion', { ...form, telephone: normalizeCameroonPhone(form.telephone), plateforme: 'web' })
      setAuth(data.user, data.access_token, data.refresh_token)
      toast.success(`Bienvenue ${data.user.nom_complet?.split(' ')[0]} !`)
      navigate(['admin','super_admin','agent'].includes(data.user.role) ? '/admin'
             : data.user.role === 'livreur' ? '/livreur' : '/')
    } catch(err) {
      toast.error(apiErr(err, 'Identifiants incorrects'))
    } finally { setLoading(false) }
  }

  return (
    <AuthLayout title={t('login_title')} subtitle={t('login_sub')}>
      <form onSubmit={submit} className="space-y-4">
        <div>
          <label className="text-xs font-semibold text-navy/70 mb-1.5 block">{t('login_phone')}</label>
          <div className="relative">
            <Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"/>
            <input className="input pl-10" placeholder="+237 6XX XXX XXX" required type="tel" inputMode="numeric" autoComplete="tel"
              value={form.telephone} onChange={e => setForm({...form, telephone: e.target.value})}/>
          </div>
        </div>
        <div>
          <div className="flex justify-between items-center mb-1.5">
            <label className="text-xs font-semibold text-navy/70">{t('login_password')}</label>
            <Link to="/mot-de-passe-oublie" className="text-[10px] text-blue-500 hover:underline font-semibold">{t('login_forgot')}</Link>
          </div>
          <div className="relative">
            <Lock size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"/>
            <input className="input pl-10 pr-10" type={show ? 'text' : 'password'} placeholder="••••••••" required
              value={form.mot_de_passe} onChange={e => setForm({...form, mot_de_passe: e.target.value})}/>
            <button type="button" onClick={() => setShow(!show)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-navy">
              {show ? <EyeOff size={16}/> : <Eye size={16}/>}
            </button>
          </div>
        </div>
        <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2">
          {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <>{t('login_submit')} <ArrowRight size={16}/></>}
        </button>
      </form>
      <p className="text-center text-sm text-gray-500 mt-4">
        {t('login_no_account')} <Link to="/inscription" className="text-blue font-semibold hover:underline">{t('login_create')}</Link>
      </p>
    </AuthLayout>
  )
}

// ── INSCRIPTION (3 étapes) ────────────────────────────────────
export function Inscription() {
  const [step, setStep] = useState(1)
  const [tel, setTel] = useState('')
  const [email, setEmail] = useState('')
  const [op, setOp] = useState('MTN')
  const [otp, setOtp] = useState(['','','','','',''])
  const [otpCanal, setOtpCanal] = useState('email')
  const [form, setForm] = useState({ nom_complet:'', mot_de_passe:'', role:'client', tel2:'' })
  const [show, setShow] = useState(false)
  const [loading, setLoading] = useState(false)
  const { setAuth } = useAuth()
  const navigate = useNavigate()

  const step1 = async e => {
    e.preventDefault()
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      toast.error('Adresse Gmail/email invalide'); return
    }
    const telNorm = normalizeCameroonPhone(tel)
    setLoading(true)
    try {
      const res = await api.post('/auth/inscription/otp', { telephone: telNorm, operateur: op, email: email.trim().toLowerCase() })
      setOtpCanal('email')
      toast.success('Code de vérification envoyé sur votre adresse email ✉️')
      setStep(2)
    } catch(err) {
      const d = err.response?.data?.detail
      toast.error(Array.isArray(d) ? (d[0]?.msg || 'Erreur de validation') : (d || 'Erreur'))
    }
    finally { setLoading(false) }
  }

  const step2 = async e => {
    e.preventDefault(); setLoading(true)
    const telNorm = normalizeCameroonPhone(tel)
    try {
      await api.post('/auth/inscription/verifier', { telephone: telNorm, otp_code: otp.join('') })
      setStep(3)
    } catch(err) { toast.error(apiErr(err, 'OTP incorrect')) }
    finally { setLoading(false) }
  }

  const step3 = async e => {
    e.preventDefault()
    if (!getPasswordStrength(form.mot_de_passe).ok) { toast.error('Mot de passe trop faible — suivez la liste des critères sous le champ'); return }
    if (form.tel2 && !isValidCameroonPhone(form.tel2)) { toast.error('Second numéro invalide (ex: +237 6XX XXX XXX)'); return }
    if (form.tel2 && normalizeCameroonPhone(form.tel2) === normalizeCameroonPhone(tel)) { toast.error('Le second numéro doit être différent du premier'); return }
    setLoading(true)
    const telNorm = normalizeCameroonPhone(tel)
    try {
      const { tel2, ...rest } = form
      const { data } = await api.post('/auth/inscription/finaliser', { telephone: telNorm, email: email || undefined, telephone_secondaire: tel2 ? normalizeCameroonPhone(tel2) : undefined, ...rest })
      setAuth(data.user, data.access_token, data.refresh_token)
      toast.success('Compte créé ! Bienvenue 🎉')
      navigate(data.user.role === 'livreur' ? '/livreur' : '/')
    } catch(err) { toast.error(apiErr(err, 'Erreur')) }
    finally { setLoading(false) }
  }

  const handleOtp = (i, val) => {
    if (!/^\d?$/.test(val)) return
    const next = [...otp]; next[i] = val; setOtp(next)
    if (val && i < 5) document.getElementById(`otp-${i+1}`)?.focus()
  }

  const handleOtpPaste = (e) => {
    e.preventDefault()
    const pasted = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6)
    if (!pasted) return
    const next = ['','','','','','']
    pasted.split('').forEach((c, i) => { next[i] = c })
    setOtp(next)
    const lastIdx = Math.min(pasted.length, 5)
    document.getElementById(`otp-${lastIdx}`)?.focus()
  }

  const handleOtpKeyDown = (i, e) => {
    if (e.key === 'Backspace' && !otp[i] && i > 0) {
      document.getElementById(`otp-${i-1}`)?.focus()
    }
  }

  return (
    <AuthLayout title="Créer un compte" subtitle="Rejoignez notre communauté">
      {/* Steps indicator */}
      <div className="flex items-center gap-2 mb-6">
        {[1,2,3].map(s => (
          <div key={s} className="flex items-center gap-2 flex-1">
            <div className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold
              ${step > s ? 'bg-forest text-white' : step === s ? 'bg-navy text-white' : 'bg-gray-200 text-gray-400'}`}>
              {step > s ? <Check size={12}/> : s}
            </div>
            {s < 3 && <div className={`flex-1 h-0.5 ${step > s ? 'bg-forest' : 'bg-gray-200'}`}/>}
          </div>
        ))}
      </div>

      {step === 1 && (
        <form onSubmit={step1} className="space-y-4 animate-fade-up">
          <div>
            <label className="text-xs font-semibold text-navy/70 mb-1.5 block">Adresse Gmail / Email <span className="text-red-500">*</span></label>
            <div className="relative">
              <Mail size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"/>
              <input className="input pl-10" placeholder="exemple@gmail.com" required type="email" autoComplete="email"
                value={email} onChange={e => setEmail(e.target.value)}/>
            </div>
            <p className="text-[10px] text-gray-400 mt-1">✉️ Le code de vérification sera envoyé sur cet email</p>
          </div>
          <div>
            <label className="text-xs font-semibold text-navy/70 mb-1.5 block">Numéro de téléphone</label>
            <div className="relative"><Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"/>
              <input className="input pl-10" placeholder="+237 6XX XXX XXX" required type="tel" inputMode="numeric" autoComplete="tel" value={tel} onChange={e => setTel(e.target.value)}/>
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-navy/70 mb-1.5 block">Opérateur Mobile Money</label>
            <div className="grid grid-cols-2 gap-3">
              {['MTN','Orange'].map(o => (
                <button key={o} type="button" onClick={() => setOp(o)}
                  className={`py-3 rounded-xl border-2 text-sm font-semibold transition-colors
                    ${op === o ? 'border-navy bg-navy text-white' : 'border-gray-200 text-gray-600 hover:border-navy/30'}`}>
                  <span className="inline-flex items-center justify-center gap-2"><img src={o === 'MTN' ? '/images/paiements/mtn-momo.svg' : '/images/paiements/orange-money.svg'} alt={o} className={`h-5 w-auto object-contain rounded ${op === o ? 'bg-white' : ''}`}/> {o}</span>
                </button>
              ))}
            </div>
          </div>
          <button type="submit" disabled={loading} className="btn-primary w-full flex items-center justify-center gap-2">
            {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <>Envoyer le code OTP <ArrowRight size={16}/></>}
          </button>
        </form>
      )}

      {step === 2 && (
        <form onSubmit={step2} className="space-y-5 animate-fade-up">
          <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 text-center">
            <p className="text-sm text-blue-800 font-semibold">
              ✉️ Code envoyé sur votre adresse email
            </p>
            <p className="text-xs text-blue-600 mt-0.5">{email}</p>
          </div>
          <div className="flex gap-2 justify-center">
            {otp.map((d, i) => (
              <input key={i} id={`otp-${i}`} maxLength={1} value={d}
                onChange={e => handleOtp(i, e.target.value)}
                onPaste={i === 0 ? handleOtpPaste : e => e.preventDefault() || handleOtpPaste(e)}
                onKeyDown={e => handleOtpKeyDown(i, e)}
                inputMode="numeric" autoComplete={i === 0 ? 'one-time-code' : 'off'}
                className="w-11 h-14 border-2 border-gray-200 focus:border-navy rounded-xl text-center text-xl font-bold text-navy focus:outline-none transition-colors"/>
            ))}
          </div>
          <p className="text-xs text-gray-400 text-center">Collez le code directement depuis l'email</p>
          <button type="submit" disabled={loading || otp.join('').length < 6} className="btn-primary w-full flex items-center justify-center gap-2">
            {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <>Vérifier <ArrowRight size={16}/></>}
          </button>
          <button type="button" onClick={() => setStep(1)} className="btn-ghost w-full">← Changer de numéro</button>
        </form>
      )}

      {step === 3 && (
        <form onSubmit={step3} className="space-y-4 animate-fade-up">
          <div>
            <label className="text-xs font-semibold text-navy/70 mb-1.5 block">Nom complet</label>
            <input className="input" placeholder="Jean-Baptiste Mbarga" required
              value={form.nom_complet} onChange={e => setForm({...form, nom_complet: e.target.value})}/>
          </div>
          <div>
            <label className="text-xs font-semibold text-navy/70 mb-1.5 block">Je suis…</label>
            <div className="grid grid-cols-2 gap-3">
              {[
                { val:'client',  emoji:'🛒', label:'Client',  sub:'Je veux commander' },
                { val:'livreur', emoji:'🛵', label:'Livreur', sub:'Je veux livrer' },
              ].map(r => (
                <button key={r.val} type="button" onClick={() => setForm({...form, role: r.val})}
                  className={`py-4 px-3 rounded-xl border-2 text-center transition-all
                    ${form.role === r.val
                      ? 'border-navy bg-navy text-white shadow-md'
                      : 'border-gray-200 text-gray-600 hover:border-navy/30 bg-white'}`}>
                  <div className="text-2xl mb-1">{r.emoji}</div>
                  <div className="font-bold text-sm">{r.label}</div>
                  <div className={`text-[10px] mt-0.5 ${form.role === r.val ? 'text-white/60' : 'text-gray-400'}`}>{r.sub}</div>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-xs font-semibold text-navy/70 mb-1.5 block">Second numéro de téléphone <span className="text-gray-400 font-normal">(optionnel)</span></label>
            <div className="relative"><Phone size={16} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-gray-400"/>
              <input className="input pl-10" placeholder="+237 6XX XXX XXX" type="tel" inputMode="numeric" value={form.tel2} onChange={e => setForm({...form, tel2: e.target.value})}/>
            </div>
            <p className="text-[10px] text-gray-400 mt-1">Ex : un numéro Orange en plus de votre MTN</p>
          </div>
          <div>
            <label className="text-xs font-semibold text-navy/70 mb-1.5 block">Mot de passe</label>
            <div className="relative">
              <input className="input pr-10" type={show ? 'text' : 'password'} placeholder="8+ car., majuscule, chiffre, spécial" required minLength={8}
                value={form.mot_de_passe} onChange={e => setForm({...form, mot_de_passe: e.target.value})}/>
              <button type="button" onClick={() => setShow(!show)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400">
                {show ? <EyeOff size={16}/> : <Eye size={16}/>}
              </button>
            </div>
            <PasswordStrength password={form.mot_de_passe}/>
          </div>
          <button type="submit" disabled={loading || !getPasswordStrength(form.mot_de_passe).ok}
            className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-50">
            {loading ? <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin"/> : <>Créer mon compte 🎉</>}
          </button>
          {form.mot_de_passe && !getPasswordStrength(form.mot_de_passe).ok && (
            <p className="text-[11px] text-amber-600 font-semibold text-center">
              Le mot de passe doit atteindre le niveau « Fort » pour créer le compte
            </p>
          )}
        </form>
      )}

      <p className="text-center text-sm text-gray-500 mt-4">
        Déjà un compte ? <Link to="/connexion" className="text-blue font-semibold hover:underline">Se connecter</Link>
      </p>
    </AuthLayout>
  )
}

function AuthLayout({ title, subtitle, children }) {
  return (
    <div className="min-h-screen bg-cream flex">
      {/* Panneau gauche déco */}
      <div className="hidden lg:flex lg:w-1/2 bg-navy relative overflow-hidden items-center justify-center">
        <div className="absolute inset-0 opacity-20" style={{backgroundImage:'radial-gradient(ellipse at 50% 50%, #E8920A, transparent 70%)'}}/>
        <div className="relative text-center px-12">
          <div className="text-7xl mb-6">🏪</div>
          <h2 className="font-serif text-white text-4xl font-bold mb-4">Marché·CM</h2>
          <p className="text-white/60 text-lg leading-relaxed">Votre marché camerounais local livré à domicile, en 1h à 1h30.</p>
          <div className="mt-8 grid grid-cols-2 gap-4">
            {[['🛵','Livraison rapide'],['🌿','Produits frais'],['🇨🇲','100% local'],['⭐','Programme fidélité']].map(([e,l]) => (
              <div key={l} className="bg-white/5 rounded-xl p-3 flex items-center gap-2">
                <span className="text-2xl">{e}</span>
                <span className="text-white/70 text-sm">{l}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Formulaire */}
      <div className="flex-1 flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-md">
          <Link to="/" className="font-serif text-navy text-2xl font-bold tracking-widest lg:hidden block mb-8">MARCHÉ<span className="text-amber">·CM</span></Link>
          <h1 className="section-title text-3xl mb-1">{title}</h1>
          <p className="text-gray-500 text-sm mb-6">{subtitle}</p>
          {children}
        </div>
      </div>
    </div>
  )
}
