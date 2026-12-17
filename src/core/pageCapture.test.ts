import { describe, expect, it } from 'vitest'
import { bookmarkletCode, bookmarkletHref, MAX_CAPTURE_CHARS, readReceived, RECEIVE_PREFIX } from './pageCapture'

const hashOf = (data: unknown) => RECEIVE_PREFIX + encodeURIComponent(JSON.stringify(data))

describe('bouton « → Mon Plan 3D »', () => {
  it('est un favori javascript: valide, qui n’ouvre que l’application', () => {
    const code = bookmarkletCode('http://127.0.0.1:5173')
    expect(() => new Function(code)).not.toThrow()
    // Le navigateur décode les « % » d'un favori : le code n'en contient aucun.
    expect(code).not.toContain('%')
    // Aucune autre adresse que celle de l'application.
    expect(code.match(/https?:\/\/[^"'\s]+/g)).toEqual(['http://127.0.0.1:5173'])
    const href = bookmarkletHref('http://127.0.0.1:5173')
    expect(href.startsWith('javascript:')).toBe(true)
    expect(decodeURIComponent(href.slice('javascript:'.length))).toBe(code)
  })
})

describe('réception d’une page', () => {
  it('relit l’adresse et la page envoyées', () => {
    expect(readReceived(hashOf({ v: 1, url: 'https://www.conforama.fr/canape/p/1', html: '<p>Canapé</p>' }))).toEqual({ url: 'https://www.conforama.fr/canape/p/1', html: '<p>Canapé</p>' })
  })

  it('ignore une autre adresse ou un contenu invalide', () => {
    expect(readReceived('#/projet/abc')).toBeNull()
    expect(readReceived(RECEIVE_PREFIX + '%E0%A4%A')).toBeNull()
    expect(readReceived(RECEIVE_PREFIX + encodeURIComponent('pas du json'))).toBeNull()
    expect(readReceived(hashOf({ v: 2, url: 'https://a.fr/', html: '' }))).toBeNull()
    expect(readReceived(hashOf({ v: 1, url: 'javascript:alert(1)', html: '' }))).toBeNull()
    expect(readReceived(hashOf({ v: 1, url: 'https://moi:secret@a.fr/', html: '' }))).toBeNull()
    expect(readReceived(hashOf({ v: 1, url: 'https://a.fr/', html: 'x'.repeat(MAX_CAPTURE_CHARS + 1) }))).toBeNull()
  })
})
