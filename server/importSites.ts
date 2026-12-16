/** Liste modifiable des sites dont une page produit peut être lue : `data/import-sites.json`. */
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { DEFAULT_IMPORT_SITES, normalizeSite } from '../src/core/productImport'

const schema = z.object({ version: z.literal(1), sites: z.array(z.string()).max(100) })

export class ImportSites {
  readonly file: string
  constructor(readonly dataDir: string) {
    this.file = join(dataDir, 'import-sites.json')
  }

  /** Fichier absent : liste de départ. Fichier abîmé : liste de départ aussi, sans l'écraser. */
  async read(): Promise<string[]> {
    try {
      const r = schema.safeParse(JSON.parse(await readFile(this.file, 'utf8')))
      if (r.success) return r.data.sites.map(normalizeSite).filter((s): s is string => s !== null)
    } catch {
      // absent ou illisible
    }
    return [...DEFAULT_IMPORT_SITES]
  }

  async write(sites: string[]): Promise<string[]> {
    const clean = [...new Set(sites.map(normalizeSite).filter((s): s is string => s !== null))]
    await mkdir(this.dataDir, { recursive: true })
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`
    await writeFile(tmp, JSON.stringify({ version: 1, sites: clean }, null, 2), 'utf8')
    await rename(tmp, this.file)
    return clean
  }
}
