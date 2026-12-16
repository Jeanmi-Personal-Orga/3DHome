/** Stockage des projets dans `data/projects/<id>.json` (docs/DONNEES.md, « Serveur local »). */
import { mkdir, readdir, readFile, rename, rm, writeFile, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PROJECT_ID_PATTERN, parseProject, type Project } from '../src/core/schema'

export const KEPT_VERSIONS = 5

/** Version précédente d'un projet : nom du fichier, date d'enregistrement, et nom du projet si elle est lisible. */
export type VersionInfo = { version: string; savedAt: string; name: string | null; valid: boolean }

const VERSION_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}-\d{3}Z\.json$/

export type ProjectSummary = { id: string; name: string; updatedAt: string } | { id: string; invalid: true; errors: string[] }

export class Storage {
  readonly projectsDir: string
  readonly versionsDir: string

  constructor(dataDir: string) {
    this.projectsDir = join(dataDir, 'projects')
    this.versionsDir = join(dataDir, 'projects', '.versions')
  }

  /** Protège contre `../` : seul un identifiant simple est accepté. */
  static isValidId(id: string): boolean {
    return PROJECT_ID_PATTERN.test(id)
  }

  private file(id: string) {
    if (!Storage.isValidId(id)) throw new Error('Identifiant invalide')
    return join(this.projectsDir, `${id}.json`)
  }

  async list(): Promise<ProjectSummary[]> {
    await mkdir(this.projectsDir, { recursive: true })
    const names = (await readdir(this.projectsDir)).filter((f) => f.endsWith('.json'))
    const out: ProjectSummary[] = []
    for (const name of names) {
      const id = name.slice(0, -5)
      if (!Storage.isValidId(id)) continue
      const r = await this.read(id)
      if (r.kind === 'ok') out.push({ id, name: r.project.name, updatedAt: r.project.updatedAt })
      else if (r.kind === 'invalid') out.push({ id, invalid: true, errors: r.errors })
    }
    return out.sort((a, b) => ('updatedAt' in b ? b.updatedAt : '').localeCompare('updatedAt' in a ? a.updatedAt : ''))
  }

  async read(id: string): Promise<{ kind: 'ok'; project: Project } | { kind: 'missing' } | { kind: 'invalid'; errors: string[] }> {
    let text: string
    try {
      text = await readFile(this.file(id), 'utf8')
    } catch {
      return { kind: 'missing' }
    }
    let data: unknown
    try {
      data = JSON.parse(text)
    } catch {
      return { kind: 'invalid', errors: ['Le fichier n’est pas un JSON lisible.'] }
    }
    const r = parseProject(data)
    return r.ok ? { kind: 'ok', project: r.project } : { kind: 'invalid', errors: r.errors }
  }

  /** Écrit dans un fichier temporaire puis le renomme ; l'ancienne version est conservée (5 au plus). */
  async write(project: Project): Promise<void> {
    const target = this.file(project.id)
    await mkdir(this.projectsDir, { recursive: true })
    const versions = join(this.versionsDir, project.id)
    try {
      await mkdir(versions, { recursive: true })
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      await copyFile(target, join(versions, `${stamp}.json`))
      const old = (await readdir(versions)).filter((f) => f.endsWith('.json')).sort()
      for (const f of old.slice(0, Math.max(0, old.length - KEPT_VERSIONS))) await rm(join(versions, f))
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') throw e
    }
    const tmp = `${target}.${process.pid}.${Date.now()}.tmp`
    await writeFile(tmp, JSON.stringify(project, null, 2), 'utf8')
    await rename(tmp, target)
  }

  async versions(id: string): Promise<string[]> {
    try {
      return (await readdir(join(this.versionsDir, id))).filter((f) => f.endsWith('.json')).sort()
    } catch {
      return []
    }
  }

  /** Versions précédentes, de la plus récente à la plus ancienne, chacune vérifiée. */
  async versionInfos(id: string): Promise<VersionInfo[]> {
    if (!Storage.isValidId(id)) return []
    const out: VersionInfo[] = []
    for (const version of (await this.versions(id)).filter((v) => VERSION_PATTERN.test(v)).reverse()) {
      const [date, time] = version.slice(0, -5).split('T') as [string, string]
      const savedAt = `${date}T${time.slice(0, 8).replace(/-/g, ':')}.${time.slice(9, 12)}Z`
      let name: string | null = null
      let valid = false
      try {
        const r = parseProject(JSON.parse(await readFile(join(this.versionsDir, id, version), 'utf8')))
        if (r.ok) {
          valid = r.project.id === id
          name = r.project.name
        }
      } catch {
        // illisible : signalée comme non restaurable
      }
      out.push({ version, savedAt, name, valid })
    }
    return out
  }

  /**
   * Remet une version précédente en place. Le fichier actuel n'est jamais perdu : lisible, il devient une version
   * précédente (comme à chaque enregistrement) ; abîmé, il est mis de côté sous `<date>.abime` dans le même dossier.
   */
  async restore(id: string, version: string): Promise<{ ok: true; project: Project } | { ok: false; reason: string }> {
    if (!Storage.isValidId(id) || !VERSION_PATTERN.test(version)) return { ok: false, reason: 'Version inconnue.' }
    let data: unknown
    try {
      data = JSON.parse(await readFile(join(this.versionsDir, id, version), 'utf8'))
    } catch {
      return { ok: false, reason: 'Cette version est introuvable ou illisible.' }
    }
    const r = parseProject(data)
    if (!r.ok || r.project.id !== id) return { ok: false, reason: 'Cette version est abîmée elle aussi : choisis-en une autre.' }
    const current = await this.read(id)
    if (current.kind === 'invalid') {
      const stamp = new Date().toISOString().replace(/[:.]/g, '-')
      await mkdir(join(this.versionsDir, id), { recursive: true })
      await rename(this.file(id), join(this.versionsDir, id, `${stamp}.abime`))
    }
    await this.write(r.project)
    return { ok: true, project: r.project }
  }

  async exists(id: string): Promise<boolean> {
    return (await this.read(id)).kind !== 'missing'
  }

  async remove(id: string): Promise<boolean> {
    try {
      await rm(this.file(id))
      return true
    } catch {
      return false
    }
  }
}
