import { describe, expect, it } from 'vitest'
import { checkGlb, MAX_MODEL_BYTES, tinyGlb } from './glb'

describe('vérification d’un modèle GLB', () => {
  it('accepte un GLB autonome, textures intégrées comprises', () => {
    expect(checkGlb(tinyGlb())).toEqual({ ok: true })
    expect(checkGlb(tinyGlb({ images: [{ uri: 'data:image/png;base64,AAAA' }] }))).toEqual({ ok: true })
  })

  it('refuse ce qui n’est pas un GLB, un GLB abîmé ou trop lourd', () => {
    expect(checkGlb(new TextEncoder().encode('{"asset":{"version":"2.0"}} pas un glb')).ok).toBe(false)
    const cut = tinyGlb().subarray(0, 40)
    expect(checkGlb(cut)).toMatchObject({ ok: false, reason: expect.stringContaining('abîmé') })
    const big = new Uint8Array(MAX_MODEL_BYTES + 1)
    expect(checkGlb(big)).toMatchObject({ ok: false, reason: expect.stringContaining('50 Mo') })
  })

  it('refuse un modèle qui irait chercher un fichier ou une adresse web', () => {
    expect(checkGlb(tinyGlb({ images: [{ uri: 'https://exemple.test/bois.jpg' }] }))).toMatchObject({ ok: false, reason: expect.stringContaining('adresses web') })
    expect(checkGlb(tinyGlb({ buffers: [{ byteLength: 36, uri: 'modele.bin' }] })).ok).toBe(false)
  })

  it('refuse un modèle qui demande un décodeur supplémentaire', () => {
    expect(checkGlb(tinyGlb({ extensionsUsed: ['KHR_draco_mesh_compression'], extensionsRequired: ['KHR_draco_mesh_compression'] }))).toMatchObject({
      ok: false,
      reason: expect.stringContaining('Draco'),
    })
    expect(checkGlb(tinyGlb({ extensionsUsed: ['KHR_texture_basisu'] })).ok).toBe(false)
    // Une extension ordinaire (matériaux) reste acceptée.
    expect(checkGlb(tinyGlb({ extensionsUsed: ['KHR_materials_emissive_strength'] })).ok).toBe(true)
  })
})
