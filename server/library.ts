/** Bibliothèque de produits partagée entre les projets : `data/library.json` (docs/DONNEES.md). */
import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { emptyLibrary, parseLibrary, type Library } from '../src/core/library'

export class LibraryStore {
  readonly file: string

  constructor(readonly dataDir: string) {
    this.file = join(dataDir, 'library.json')
  }

  /** Bibliothèque absente : vide. Fichier abîmé : signalé, jamais remplacé en silence. */
  async read(): Promise<{ kind: 'ok'; library: Library } | { kind: 'invalid'; errors: string[] }> {
    let text: string
    try {
      text = await readFile(this.file, 'utf8')
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return { kind: 'ok', library: emptyLibrary() }
      throw e
    }
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      return { kind: 'invalid', errors: ['JSON illisible'] }
    }
    const r = parseLibrary(data)
    return r.ok ? { kind: 'ok', library: r.library } : { kind: 'invalid', errors: r.errors }
  }

  /** Écriture atomique ; la version précédente est gardée dans `library.previous.json`. */
  async write(library: Library): Promise<void> {
    await mkdir(this.dataDir, { recursive: true })
    try {
      await copyFile(this.file, join(this.dataDir, 'library.previous.json'))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`
    await writeFile(tmp, JSON.stringify(library, null, 2), 'utf8')
    await rename(tmp, this.file)
  }
}
