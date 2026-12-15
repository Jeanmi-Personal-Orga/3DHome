/**
 * Liens « Chercher chez… » du catalogue. L'application n'ouvre aucune de ces pages elle-même : c'est le navigateur
 * de l'utilisateur qui les ouvre, dans un nouvel onglet, quand il clique. Rien n'est lu ni recopié.
 */
import type { CatalogRoom } from './catalog'

export type Shop = {
  id: string
  name: string
  home: string
  /** Adresse de recherche, `{q}` remplacé par les mots cherchés ; `null` si elle n'a pas pu être vérifiée. */
  search: string | null
}

export const SHOPS: Shop[] = [
  // Vérifiée le 15/12/2026 sur le formulaire de recherche de la page d'accueil (champ `q`).
  { id: 'ikea', name: 'IKEA', home: 'https://www.ikea.com/fr/fr/', search: 'https://www.ikea.com/fr/fr/search/?q={q}' },
  // Ces sites refusent la lecture automatique (403) : adresse de recherche non vérifiée, on ouvre l'accueil.
  { id: 'but', name: 'But', home: 'https://www.but.fr/', search: null },
  { id: 'leroymerlin', name: 'Leroy Merlin', home: 'https://www.leroymerlin.fr/', search: null },
]

/** Mots cherchés pour chaque catégorie du catalogue. */
export const ROOM_SEARCH: Record<CatalogRoom, string> = {
  kitchen: 'cuisine',
  bedroom: 'chambre',
  living: 'salon',
  bathroom: 'salle de bain',
  entry: 'meuble entrée',
  office: 'bureau',
  storage: 'rangement',
}

/** Lien vers la recherche du site, ou son accueil si la recherche n'est pas connue. */
export function shopLink(shop: Shop, words: string): { href: string; searches: boolean } {
  const q = words.trim()
  if (!shop.search || !q) return { href: shop.home, searches: false }
  return { href: shop.search.replace('{q}', encodeURIComponent(q)), searches: true }
}
