import { API_URL } from './client'

/**
 * Kitabın kapak adresi. Sunucu kendi barındırdığı kapaklar için `/static/…`
 * biçiminde kısa adres döner; telefonda başına sunucu adresi eklenmelidir.
 */
export function coverSource(url?: string | null, isbn?: string | null): string | null {
  if (url) return url.startsWith('/') ? `${API_URL}${url}` : url
  const digits = (isbn ?? '').replace(/[^0-9Xx]/g, '')
  // `default=false` olmadan Open Library kapağı olmayan kitap için boş bir
  // görsel döner; bu haliyle 404 verir ve karoya düşeriz.
  return digits ? `https://covers.openlibrary.org/b/isbn/${digits}-M.jpg?default=false` : null
}
