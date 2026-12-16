/**
 * Lecture du texte de l'image de fond (étape 16), dans le navigateur, avec tesseract.js. Le moteur, les données
 * françaises et l'image viennent du serveur local (/ocr/ et /api/images/) : aucune autre adresse n'est contactée.
 * L'image est lue pièce par pièce (zones calculées par `roomRects`) : les murs et le reste du dessin ne gênent pas
 * la lecture. Le résultat est gardé pour la visite : une même image avec les mêmes pièces n'est lue qu'une fois.
 */
import { createWorker, OEM, PSM } from 'tesseract.js'
import type { ImageRect, OcrLine } from '../core/roomNames'

export type TextReading = { ok: true; lines: OcrLine[] } | { ok: false; reason: string }

const cache = new Map<string, Promise<TextReading>>()

function imageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight })
    img.onerror = () => reject(new Error('Image illisible.'))
    img.src = url
  })
}

async function read(url: string, rects: ImageRect[], onProgress: (p: number) => void): Promise<TextReading> {
  const worker = await createWorker('fra', OEM.LSTM_ONLY, {
    workerPath: '/ocr/worker.min.js',
    corePath: '/ocr/',
    langPath: '/ocr',
    gzip: true,
    cacheMethod: 'none',
    workerBlobURL: false,
  })
  try {
    await worker.setParameters({ tessedit_pageseg_mode: PSM.AUTO })
    const lines: OcrLine[] = []
    for (const [k, rectangle] of rects.entries()) {
      onProgress(k / rects.length)
      const { data } = await worker.recognize(url, { rectangle }, { blocks: true })
      for (const block of data.blocks ?? [])
        for (const para of block.paragraphs) for (const line of para.lines) lines.push({ words: line.words.map((w) => ({ text: w.text, confidence: w.confidence, bbox: w.bbox })) })
    }
    onProgress(1)
    return { ok: true, lines }
  } finally {
    await worker.terminate()
  }
}

/** `rectsFor` reçoit la taille de l'image et donne les zones à lire (une par pièce). */
export async function readImageText(imageId: string, rectsFor: (width: number, height: number) => ImageRect[], onProgress: (p: number) => void = () => {}): Promise<TextReading> {
  const url = `/api/images/${encodeURIComponent(imageId)}`
  let rects: ImageRect[]
  try {
    const { width, height } = await imageSize(url)
    rects = rectsFor(width, height)
  } catch {
    return { ok: false, reason: 'Impossible de lire l’image de fond.' }
  }
  if (rects.length === 0) return { ok: false, reason: 'Les pièces sont en dehors de l’image de fond : vérifie sa position et son échelle.' }
  const key = `${imageId}:${JSON.stringify(rects)}`
  let p = cache.get(key)
  if (!p) {
    p = read(url, rects, onProgress).catch((): TextReading => ({ ok: false, reason: 'Impossible de lire le texte de l’image. Nomme les pièces à la main (clic sur une pièce).' }))
    cache.set(key, p)
  }
  return p
}
