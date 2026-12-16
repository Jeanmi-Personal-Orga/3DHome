/**
 * Lecture des murs de l'image de fond, dans le navigateur : les pixels viennent du serveur local
 * (même origine) et l'analyse se fait sur place (src/core/detect.ts). Aucune autre sortie réseau.
 */
import { useEffect, useState } from 'react'
import { detectWalls, type Band, type Detection } from '../core/detect'

/** Au-delà, l'image est réduite avant l'analyse : les murs restent lisibles et le calcul reste rapide. */
const MAX_SIDE = 2400

const cache = new Map<string, Promise<Detection>>()

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Image illisible.'))
    img.src = url
  })
}

async function analyse(imageId: string): Promise<Detection> {
  const img = await loadImage(`/api/images/${imageId}`)
  const k = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * k))
  const h = Math.max(1, Math.round(img.naturalHeight * k))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { ok: false, reason: 'Le navigateur ne permet pas de lire l’image.' }
  ctx.drawImage(img, 0, 0, w, h)
  const d = detectWalls(ctx.getImageData(0, 0, w, h))
  if (!d.ok || k === 1) return d
  // Retour aux pixels de l'image d'origine, ceux de l'échelle du projet.
  const back = (b: Band): Band => ({
    ...b,
    c: b.c / k,
    from: b.from / k,
    to: b.to / k,
    thickness: b.thickness / k,
    ...(b.openings ? { openings: b.openings.map((o) => ({ ...o, from: o.from / k, to: o.to / k })) } : {}),
  })
  return { ok: true, wallThickness: d.wallThickness / k, bands: d.bands.map(back) }
}

/** Murs lus sur l'image (calculés une seule fois par image). */
export function imageWalls(imageId: string): Promise<Detection> {
  let p = cache.get(imageId)
  if (!p) {
    p = analyse(imageId).catch((): Detection => ({ ok: false, reason: 'Impossible de lire l’image de fond. Trace les murs à la main (mode Manuel).' }))
    cache.set(imageId, p)
  }
  return p
}

/** Même chose sous forme de hook ; `null` tant que l'analyse n'est pas finie ou pas demandée. */
export function useImageWalls(imageId: string | null): Detection | null {
  const [result, setResult] = useState<{ id: string; d: Detection } | null>(null)
  useEffect(() => {
    if (!imageId) return
    let alive = true
    void imageWalls(imageId).then((d) => alive && setResult({ id: imageId, d }))
    return () => {
      alive = false
    }
  }, [imageId])
  return imageId && result?.id === imageId ? result.d : null
}
