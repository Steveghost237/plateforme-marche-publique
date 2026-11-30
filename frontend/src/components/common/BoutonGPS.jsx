import { useState } from 'react'
import { MapPin } from 'lucide-react'
import toast from 'react-hot-toast'

// Bouton "Utiliser ma position" : capture le GPS du navigateur, reverse-geocode
// en adresse (quartier, ville) et remonte via onCoords({latitude, longitude, quartier, ville}).
// Si refusé ou échec geocoding, le backend géocode le nom de l'adresse.
export default function BoutonGPS({ onCoords }) {
  const [loading, setLoading] = useState(false)
  const [captured, setCaptured] = useState(false)

  const prendre = () => {
    if (!navigator.geolocation) { toast.error('Géolocalisation non supportée'); return }
    setLoading(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords
        // Reverse geocoding OpenStreetMap Nominatim (gratuit, pas de clé API)
        try {
          const resp = await fetch(
            `https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json&accept-language=fr`,
            { headers: { 'User-Agent': 'ComeBuy-MarcheCM/1.0' } }
          )
          const data = await resp.json()
          const addr = data?.address || {}
          // Quartier : fallback sur "Ma position" si Nominatim ne trouve pas de nom
          const quartier = addr.suburb || addr.neighbourhood || addr.village || addr.quarter
                        || addr.road || addr.residential || addr.hamlet || 'Ma position'
          // Ville : on garde la vraie valeur retournée, sans normalisation
          const ville = addr.city || addr.town || addr.municipality || addr.state || addr.country || ''
          onCoords({ latitude, longitude, quartier, ville })
          setCaptured(true); setLoading(false)
          toast.success(`Position enregistrée — ${quartier}, ${ville}`)
        } catch {
          // Si geocoding échoue, on garde les coordonnées brutes
          onCoords({ latitude, longitude })
          setCaptured(true); setLoading(false)
          toast.success('Position GPS enregistrée — complétez l\'adresse')
        }
      },
      () => {
        setLoading(false)
        toast.error('Position refusée — l\'adresse sera localisée automatiquement par son nom')
      },
      { timeout: 10000, enableHighAccuracy: true })
  }

  return (
    <button type="button" onClick={prendre}
      className={`w-full border rounded-xl px-3 py-2.5 text-sm font-medium flex items-center justify-center gap-2 transition-all ${
        captured ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                 : 'border-blue-200 bg-blue-50 text-blue-700 hover:bg-blue-100'}`}>
      <MapPin size={14} className={loading ? 'animate-pulse' : ''}/>
      {loading ? 'Localisation en cours…' : captured ? 'Position GPS enregistrée ✓' : 'Utiliser ma position actuelle (plus précis)'}
    </button>
  )
}
