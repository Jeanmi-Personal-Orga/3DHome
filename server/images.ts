/** Images de fond : PNG, JPG ou WebP, 20 Mo au plus, dans `data/images/` (docs/DONNEES.md). */
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, readdir, writeFile, rename } from 'node:fs/promises'
import { join } from 'node:path'

export const MAX_IMAGE_BYTES = 20 * 1024 * 1024
export const IMAGE_ID_PATTERN = /^[a-f0-9]{24}$/

const TYPES = { png: 'image/png', jpg: 'image/jpeg', webp: 'image/webp' } as const
type Ext = keyof typeof TYPES

/** Le type est lu dans les premiers octets du fichier, pas dans son nom ni dans l'en-tête envoyé. */
export function sniffImage(bytes: Uint8Array): Ext | null {
  const b = (i: number) => bytes[i]
  if (bytes.length >= 8 && b(0) === 0x89 && b(1) === 0x50 && b(2) === 0x4e && b(3) === 0x47 && b(4) === 0x0d && b(5) === 0x0a && b(6) === 0x1a && b(7) === 0x0a) return 'png'
  if (bytes.length >= 3 && b(0) === 0xff && b(1) === 0xd8 && b(2) === 0xff) return 'jpg'
  const ascii = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to))
  if (bytes.length >= 12 && ascii(0, 4) === 'RIFF' && ascii(8, 12) === 'WEBP') return 'webp'
  return null
}

export class ImageStore {
  readonly dir: string
  constructor(dataDir: string) {
    this.dir = join(dataDir, 'images')
  }

  async save(bytes: Uint8Array): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
    if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, reason: 'Image trop lourde : 20 Mo au maximum.' }
    const ext = sniffImage(bytes)
    if (!ext) return { ok: false, reason: 'Format non reconnu. Utilise une image PNG, JPG ou WebP (pour un PDF, fais une capture d’écran).' }
    await mkdir(this.dir, { recursive: true })
    const id = randomBytes(12).toString('hex')
    const target = join(this.dir, `${id}.${ext}`)
    await writeFile(`${target}.tmp`, bytes)
    await rename(`${target}.tmp`, target)
    return { ok: true, id }
  }

  /**
   * Import d'un projet : garde l'identifiant d'origine s'il est libre, ou s'il désigne déjà exactement la même image ;
   * sinon l'image reçoit un nouvel identifiant. Le contenu est vérifié comme pour un envoi.
   */
  async restore(id: string, bytes: Uint8Array): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
    if (!IMAGE_ID_PATTERN.test(id)) return this.save(bytes)
    const existing = await this.read(id)
    if (existing) return Buffer.compare(Buffer.from(existing.bytes), Buffer.from(bytes)) === 0 ? { ok: true, id } : this.save(bytes)
    if (bytes.length > MAX_IMAGE_BYTES) return { ok: false, reason: 'Image trop lourde : 20 Mo au maximum.' }
    const ext = sniffImage(bytes)
    if (!ext) return { ok: false, reason: 'Une image du fichier n’est ni PNG, ni JPG, ni WebP.' }
    await mkdir(this.dir, { recursive: true })
    const target = join(this.dir, `${id}.${ext}`)
    await writeFile(`${target}.tmp`, bytes)
    await rename(`${target}.tmp`, target)
    return { ok: true, id }
  }

  async read(id: string): Promise<{ bytes: Uint8Array; type: string } | null> {
    if (!IMAGE_ID_PATTERN.test(id)) return null
    let files: string[]
    try {
      files = await readdir(this.dir)
    } catch {
      return null
    }
    for (const ext of Object.keys(TYPES) as Ext[]) {
      if (files.includes(`${id}.${ext}`)) return { bytes: await readFile(join(this.dir, `${id}.${ext}`)), type: TYPES[ext] }
    }
    return null
  }
}
