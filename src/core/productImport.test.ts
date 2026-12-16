import { describe, expect, it } from 'vitest'
import { dimensionsFromText, isAllowedHost, isPriceStale, isPublicAddress, normalizeSite, parseLengthValue, parsePagePrice, withoutPackaging } from './productImport'

describe('sites autorisés', () => {
  const sites = ['ikea.com', 'but.fr']
  it('accepte le domaine et ses sous-domaines, rien d’autre', () => {
    expect(isAllowedHost('ikea.com', sites)).toBe(true)
    expect(isAllowedHost('www.IKEA.com', sites)).toBe(true)
    expect(isAllowedHost('www.but.fr.', sites)).toBe(true)
    expect(isAllowedHost('ikea.com.example.org', sites)).toBe(false)
    expect(isAllowedHost('notikea.com', sites)).toBe(false)
    expect(isAllowedHost('leroymerlin.fr', sites)).toBe(false)
    expect(isAllowedHost('localhost', sites)).toBe(false)
  })
  it('un site saisi est ramené à son domaine', () => {
    expect(normalizeSite(' https://www.Conforama.fr/canape ')).toBe('conforama.fr')
    expect(normalizeSite('maisons-du-monde.com')).toBe('maisons-du-monde.com')
    expect(normalizeSite('localhost')).toBeNull()
    expect(normalizeSite('127.0.0.1')).toBeNull()
    expect(normalizeSite('pas un site')).toBeNull()
  })
})

describe('adresses publiques', () => {
  it('refuse les adresses locales, privées et réservées', () => {
    for (const ip of ['127.0.0.1', '10.0.0.5', '172.16.0.1', '172.31.255.255', '192.168.1.10', '169.254.169.254', '100.64.0.1', '0.0.0.0', '224.0.0.1', '255.255.255.255', '::1', '::', 'fe80::1', 'fd00::1', 'fc12::1', '::ffff:127.0.0.1', '::ffff:7f00:1', 'ff02::1', 'n’importe quoi'])
      expect(isPublicAddress(ip), ip).toBe(false)
  })
  it('accepte les adresses publiques', () => {
    for (const ip of ['23.45.67.89', '172.32.0.1', '8.8.8.8', '2a02:26f0:1::1', '[2001:4860::8888]']) expect(isPublicAddress(ip), ip).toBe(true)
  })
})

describe('prix lus sur une page', () => {
  it('formats courants, en centimes', () => {
    expect(parsePagePrice('499')).toBe(49900)
    expect(parsePagePrice('1 234,50 €')).toBe(123450)
    expect(parsePagePrice('1\u202f234,50\u00a0€')).toBe(123450)
    expect(parsePagePrice('1234.5')).toBe(123450)
    expect(parsePagePrice('1.234,50')).toBe(123450)
    expect(parsePagePrice('1,234.50')).toBe(123450)
    expect(parsePagePrice('1.299')).toBe(129900)
    expect(parsePagePrice('12,99€')).toBe(1299)
    expect(parsePagePrice('499,-')).toBe(49900)
    expect(parsePagePrice(89.9)).toBe(8990)
  })
  it('illisible, nul ou négatif : inconnu, jamais 0', () => {
    for (const v of ['', 'gratuit', '0', '0,00', '-5', 'Prix sur demande', 0, -3]) expect(parsePagePrice(v)).toBeNull()
  })
})

describe('dimensions', () => {
  it('valeurs simples et QuantitativeValue', () => {
    expect(parseLengthValue('100 cm')).toBe(1000)
    expect(parseLengthValue('1,2 m')).toBe(1200)
    expect(parseLengthValue('450 mm')).toBe(450)
    expect(parseLengthValue({ value: 74, unitCode: 'CMT' })).toBe(740)
    expect(parseLengthValue({ value: '0.9', unitCode: 'MTR' })).toBe(900)
    expect(parseLengthValue({ value: 600, unitText: 'mm' })).toBe(600)
    expect(parseLengthValue('grand')).toBeNull()
    expect(parseLengthValue('0 cm')).toBeNull()
  })

  it('étiquetées dans le texte, sans les dimensions du colis', () => {
    const text =
      'Dimensions Largeur : 80 cm Profondeur: 40,5 cm Hauteur 90 cm Emballage Ce produit se compose de 2 colis Largeur: 53 cm Hauteur: 5 cm Longueur: 239 cm'
    expect(dimensionsFromText(text)).toEqual({ width: 800, depth: 405, height: 900, ambiguous: false })
    expect(withoutPackaging(text)).not.toContain('239')
  })

  it('« Longueur » : proposée mais ambiguë', () => {
    expect(dimensionsFromText('Dimensions Longueur 235 cm Largeur 100 cm Hauteur 74 cm')).toEqual({ width: 1000, depth: 2350, height: 740, ambiguous: true })
  })

  it('« L × P × H » sans étiquettes : ambiguë ; aucune dimension : rien', () => {
    expect(dimensionsFromText('Table 160 x 90 x 75 cm, plateau chêne')).toEqual({ width: 1600, depth: 900, height: 750, ambiguous: true })
    expect(dimensionsFromText('Colis 120 x 60 x 10 cm')).toEqual({ width: null, depth: null, height: null, ambiguous: false })
    expect(dimensionsFromText('Belle table en chêne massif')).toEqual({ width: null, depth: null, height: null, ambiguous: false })
  })
})

describe('date du prix', () => {
  it('signalé au-delà de 30 jours', () => {
    expect(isPriceStale('2026-11-15', '2026-12-15')).toBe(false)
    expect(isPriceStale('2026-11-14', '2026-12-15')).toBe(true)
    expect(isPriceStale(null, '2026-12-15')).toBe(false)
  })
})
