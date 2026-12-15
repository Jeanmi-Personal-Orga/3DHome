import { describe, expect, it } from 'vitest'
import { ROOM_LABELS, type CatalogRoom } from './catalog'
import { ROOM_SEARCH, SHOPS, shopLink } from './shops'

const shop = (id: string) => SHOPS.find((s) => s.id === id)!

describe('liens « Chercher chez… »', () => {
  it('IKEA : recherche des mots, encodés', () => {
    expect(shopLink(shop('ikea'), 'cuisine')).toEqual({ href: 'https://www.ikea.com/fr/fr/search/?q=cuisine', searches: true })
    expect(shopLink(shop('ikea'), ' salle de bain ').href).toBe('https://www.ikea.com/fr/fr/search/?q=salle%20de%20bain')
    expect(shopLink(shop('ikea'), 'lit & sommier').href).toBe('https://www.ikea.com/fr/fr/search/?q=lit%20%26%20sommier')
  })

  it('recherche inconnue ou mots vides : page d’accueil du site', () => {
    expect(shopLink(shop('but'), 'cuisine')).toEqual({ href: 'https://www.but.fr/', searches: false })
    expect(shopLink(shop('leroymerlin'), 'cuisine')).toEqual({ href: 'https://www.leroymerlin.fr/', searches: false })
    expect(shopLink(shop('ikea'), '  ')).toEqual({ href: 'https://www.ikea.com/fr/fr/', searches: false })
  })

  it('les trois enseignes, en https, et des mots pour chaque catégorie', () => {
    expect(SHOPS.map((s) => s.name)).toEqual(['IKEA', 'But', 'Leroy Merlin'])
    for (const s of SHOPS) expect(s.home.startsWith('https://')).toBe(true)
    for (const room of Object.keys(ROOM_LABELS) as CatalogRoom[]) expect(ROOM_SEARCH[room]).toBeTruthy()
  })
})
