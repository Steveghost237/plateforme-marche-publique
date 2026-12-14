/**
 * PaiementIntegre.jsx — Paiement directement dans la page, sans redirection.
 *
 *  - Stripe : formulaire carte intégré (PaymentElement) → confirmPayment
 *  - PayPal : boutons Smart Payment (popup, l'utilisateur reste sur le site)
 *
 * Props : cmdId, numero, total, onSuccess(), onError(msg)
 */
import { useState, useEffect, useMemo } from 'react'
import { loadStripe } from '@stripe/stripe-js'
import { Elements, PaymentElement, useStripe, useElements } from '@stripe/react-stripe-js'
import { PayPalScriptProvider, PayPalButtons } from '@paypal/react-paypal-js'
import api from '../utils/api'

const NAVY = '#0D2137', AMBER = '#F59E0B'

// ── Formulaire carte Stripe ────────────────────────────────────
function StripeCardForm({ clientSecret, onSuccess, onError, busy, setBusy }) {
  const stripe = useStripe()
  const elements = useElements()

  const payer = async (e) => {
    e.preventDefault()
    if (!stripe || !elements) return
    setBusy(true)
    const { error } = await stripe.confirmPayment({
      elements,
      confirmParams: {},
      redirect: 'if_required',   // jamais de redirection sauf si 3DS l'exige
    })
    setBusy(false)
    if (error) onError(error.message || 'Paiement refusé')
    else onSuccess()
  }

  return (
    <form onSubmit={payer} className="space-y-4">
      <PaymentElement options={{ layout: 'tabs' }} />
      <button type="submit" disabled={!stripe || busy}
        className="w-full py-3 rounded-xl font-bold text-white bg-[#635BFF] hover:bg-[#5249e0] disabled:opacity-50 transition flex items-center justify-center gap-2">
        {busy ? 'Paiement en cours…' : '💳 Payer maintenant'}
      </button>
      <p className="text-[11px] text-gray-400 text-center">Paiement sécurisé par Stripe — vos données carte ne passent jamais par nos serveurs.</p>
    </form>
  )
}

// ── Composant principal ────────────────────────────────────────
export default function PaiementIntegre({ cmdId, numero, total, mode, onSuccess, onError }) {
  const [config, setConfig] = useState(null)
  const [clientSecret, setClientSecret] = useState(null)
  const [orderId, setOrderId] = useState(null)
  const [busy, setBusy] = useState(false)
  const [initError, setInitError] = useState(null)

  // Charger les clés publiques + initier le paiement selon le mode
  useEffect(() => {
    let mounted = true
    ;(async () => {
      try {
        const { data: cfg } = await api.get('/config/paiements')
        if (!mounted) return
        setConfig(cfg)

        if (mode === 'stripe') {
          const { data } = await api.post(`/commandes/${cmdId}/initier-paiement-stripe-integre`)
          if (!mounted) return
          if (data.simulation) { setClientSecret('simulation'); return }
          if (!data.client_secret) throw new Error(data.error || 'Échec Stripe')
          setClientSecret(data.client_secret)
        } else if (mode === 'paypal') {
          const { data } = await api.post(`/commandes/${cmdId}/initier-paiement-paypal`, {
            return_url: `${window.location.origin}/commande/succes?cmd=${cmdId}&mode=paypal`,
            cancel_url: `${window.location.origin}/panier`,
          })
          if (!mounted) return
          if (data.simulation) { setOrderId('simulation'); return }
          if (!data.order_id) throw new Error(data.error || 'Échec PayPal')
          setOrderId(data.order_id)
        }
      } catch (e) {
        if (mounted) setInitError(e?.response?.data?.detail || e.message || 'Erreur d\'initialisation')
      }
    })()
    return () => { mounted = false }
  }, [cmdId, mode])

  const stripePromise = useMemo(
    () => (config?.stripe_public_key ? loadStripe(config.stripe_public_key) : null),
    [config]
  )

  const confirmer = async () => {
    try {
      const url = mode === 'stripe'
        ? `/commandes/${cmdId}/verifier-paiement-stripe-integre`
        : `/commandes/${cmdId}/verifier-paiement-paypal`
      const { data } = await api.post(url)
      if (data.success) onSuccess(data)
      else onError(data.error || 'Paiement non confirmé')
    } catch (e) {
      onError(e?.response?.data?.detail || 'Erreur de vérification')
    }
  }

  if (initError) return (
    <div className="bg-red-50 border border-red-200 rounded-xl p-4 text-sm text-red-700">{initError}</div>
  )

  if (!config || (mode === 'stripe' && !clientSecret) || (mode === 'paypal' && !orderId))
    return <div className="py-8 text-center text-sm text-gray-400 animate-pulse">Chargement du paiement sécurisé…</div>

  // ── Stripe : formulaire intégré ──────────────────────────────
  if (mode === 'stripe') {
    if (clientSecret === 'simulation') {
      return (
        <button onClick={confirmer}
          className="w-full py-3 rounded-xl font-bold text-white bg-[#635BFF]">
          💳 Simuler le paiement (mode démo)
        </button>
      )
    }
    if (!stripePromise) return <div className="text-sm text-red-600">Clé publique Stripe non configurée.</div>
    return (
      <Elements stripe={stripePromise}
        options={{ clientSecret, appearance: { theme: 'stripe', variables: { colorPrimary: NAVY, borderRadius: '10px' } }, locale: 'fr' }}>
        <StripeCardForm clientSecret={clientSecret} onSuccess={confirmer} onError={onError} busy={busy} setBusy={setBusy} />
      </Elements>
    )
  }

  // ── PayPal : boutons intégrés (popup, pas de redirection) ────
  if (mode === 'paypal') {
    if (orderId === 'simulation') {
      return (
        <button onClick={confirmer}
          className="w-full py-3 rounded-xl font-bold text-white bg-[#0070E0]">
          Simuler le paiement PayPal (mode démo)
        </button>
      )
    }
    return (
      <PayPalScriptProvider options={{ 'client-id': config.paypal_client_id, currency: 'EUR', locale: 'fr_FR' }}>
        <PayPalButtons
          style={{ layout: 'vertical', shape: 'rect', label: 'pay' }}
          forceReRender={[orderId]}
          createOrder={(_, actions) => Promise.resolve(orderId)}
          onApprove={async (_, actions) => { await confirmer() }}
          onError={(err) => onError('Erreur PayPal : ' + (err?.message || 'inconnue'))}
          onCancel={() => onError('Paiement PayPal annulé')}
        />
      </PayPalScriptProvider>
    )
  }

  return null
}
