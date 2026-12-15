/** Stockage des projets dans `data/projects/<id>.json` (docs/DONNEES.md, « Serveur local »). */
import { mkdir, readdir, readFile, rename, rm, writeFile, copyFile } from 'node:fs/promises'
import { join } from 'node:path'
import { PROJECT_ID_PATTERN, parseProject, type Project } from '../src/core/schema'

export const KEPT_VERSIONS = 5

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

  async remove(id: string): Promise<boolean> {
    try {
      await rm(this.file(id))
      return true
    } catch {
      return false
    }
  }
}
