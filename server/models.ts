/** Modèles 3D personnels : GLB autonomes, 50 Mo au plus, dans `data/models/` (docs/DONNEES.md). */
import { randomBytes } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { checkGlb } from '../src/core/glb'
import { IMAGE_ID_PATTERN } from './images'

export class ModelStore {
  readonly dir: string
  constructor(dataDir: string) {
    this.dir = join(dataDir, 'models')
  }

  private async write(id: string, bytes: Uint8Array) {
    await mkdir(this.dir, { recursive: true })
    const target = join(this.dir, `${id}.glb`)
    await writeFile(`${target}.tmp`, bytes)
    await rename(`${target}.tmp`, target)
  }

  /** Le contenu est vérifié (GLB autonome, sans décodeur à part) avant d'être enregistré. */
  async save(bytes: Uint8Array): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
    const c = checkGlb(bytes)
    if (!c.ok) return c
    const id = randomBytes(12).toString('hex')
    await this.write(id, bytes)
    return { ok: true, id }
  }

  /** Import d'un projet : comme pour les images, l'identifiant d'origine est gardé s'il est libre ou s'il désigne le même modèle. */
  async restore(id: string, bytes: Uint8Array): Promise<{ ok: true; id: string } | { ok: false; reason: string }> {
    if (!IMAGE_ID_PATTERN.test(id)) return this.save(bytes)
    const existing = await this.read(id)
    if (existing) return Buffer.compare(Buffer.from(existing), Buffer.from(bytes)) === 0 ? { ok: true, id } : this.save(bytes)
    const c = checkGlb(bytes)
    if (!c.ok) return { ok: false, reason: `Un modèle 3D du fichier est refusé : ${c.reason}` }
    await this.write(id, bytes)
    return { ok: true, id }
  }

  async read(id: string): Promise<Uint8Array | null> {
    if (!IMAGE_ID_PATTERN.test(id)) return null
    try {
      return await readFile(join(this.dir, `${id}.glb`))
    } catch {
      return null
    }
  }
}
