import { useEffect } from 'react'

const BASE = 'ComeBuy (Marché·CM)'

export default function SEO({ title, description, image, url, jsonLd }) {
  useEffect(() => {
    document.title = title ? `${title} — ${BASE}` : `${BASE} — Livraison à domicile Cameroun`

    const setMeta = (name, content) => {
      let el = document.querySelector(`meta[name="${name}"]`) || document.querySelector(`meta[property="${name}"]`)
      if (!el) {
        el = document.createElement('meta')
        el.setAttribute(name.startsWith('og:') ? 'property' : 'name', name)
        document.head.appendChild(el)
      }
      el.setAttribute('content', content || '')
    }

    if (description) {
      setMeta('description', description)
      setMeta('og:description', description)
    }
    if (title) {
      setMeta('og:title', `${title} — ${BASE}`)
    }
    if (image) {
      setMeta('og:image', image)
      setMeta('twitter:image', image)
    }
    if (url) {
      setMeta('og:url', url)
      let link = document.querySelector('link[rel="canonical"]')
      if (!link) {
        link = document.createElement('link')
        link.setAttribute('rel', 'canonical')
        document.head.appendChild(link)
      }
      link.setAttribute('href', url)
    }

    let script
    if (jsonLd) {
      script = document.createElement('script')
      script.type = 'application/ld+json'
      script.textContent = JSON.stringify(jsonLd)
      document.head.appendChild(script)
    }
    return () => { if (script) script.remove() }
  }, [title, description, image, url, jsonLd])

  return null
}
