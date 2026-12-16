/**
 * Fichier d'export d'un projet complet (docs/DONNEES.md, « Export d'un projet ») : le projet, toutes ses images et ses modèles 3D,
 * dans un seul fichier JSON. Logique pure : l'encodage des images et l'écriture sont faits par le serveur.
 */
import { z } from 'zod'
import { parseProject, type Project } from './schema'

export const PROJECT_FILE_FORMAT = 'mon-plan-3d'
export const PROJECT_FILE_VERSION = 1

/** Image embarquée : identifiant d'origine et contenu en base64 (le type est relu dans les octets à l'import). */
export type EmbeddedImage = { id: string; data: string }

export type ProjectFile = {
  format: typeof PROJECT_FILE_FORMAT
  version: typeof PROJECT_FILE_VERSION
  exportedAt: string
  project: Project
  images: EmbeddedImage[]
  /** Modèles 3D personnels (GLB en base64), même forme que les images ; absent des exports d'avant l'étape 15. */
  models: EmbeddedImage[]
}

const fileSchema = z.object({
  format: z.literal(PROJECT_FILE_FORMAT),
  version: z.literal(PROJECT_FILE_VERSION),
  exportedAt: z.string(),
  project: z.unknown(),
  images: z.array(z.object({ id: z.string().min(1).max(64), data: z.string() })),
  models: z.array(z.object({ id: z.string().min(1).max(64), data: z.string() })).default([]),
})

/** Images utilisées par le projet : image de fond de chaque niveau et photos des produits, sans doublon. */
export function projectImageIds(p: Project): string[] {
  const ids = [p.background?.imageId, ...p.levels.map((l) => l.background?.imageId), ...p.products.map((x) => x.imageId)].filter((x): x is string => !!x)
  return [...new Set(ids)]
}

/** Modèles 3D utilisés par les fiches produits du projet, sans doublon. */
export function projectModelIds(p: Project): string[] {
  return [...new Set(p.products.map((x) => x.modelId).filter((x): x is string => !!x))]
}

export function makeProjectFile(p: Project, images: EmbeddedImage[], now: string, models: EmbeddedImage[] = []): ProjectFile {
  return { format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, exportedAt: now, project: p, images, models }
}

export type ProjectFileResult = { ok: true; file: ProjectFile } | { ok: false; errors: string[] }

/** Vérifie un fichier d'export : format reconnu, projet valide, chaque image utilisée présente. */
export function parseProjectFile(data: unknown): ProjectFileResult {
  const r = fileSchema.safeParse(data)
  if (!r.success) return { ok: false, errors: ['Ce fichier n’est pas un projet exporté par Mon Plan 3D.'] }
  const project = parseProject(r.data.project)
  if (!project.ok) return { ok: false, errors: ['Le projet contenu dans ce fichier est abîmé.', ...project.errors] }
  const present = new Set(r.data.images.map((i) => i.id))
  const missing = projectImageIds(project.project).filter((id) => !present.has(id))
  if (missing.length) return { ok: false, errors: [`Image absente du fichier : ${missing.join(', ')}.`] }
  const models = new Set(r.data.models.map((m) => m.id))
  const missingModels = projectModelIds(project.project).filter((id) => !models.has(id))
  if (missingModels.length) return { ok: false, errors: [`Modèle 3D absent du fichier : ${missingModels.join(', ')}.`] }
  return { ok: true, file: { ...r.data, format: PROJECT_FILE_FORMAT, version: PROJECT_FILE_VERSION, project: project.project } }
}

/** Remplace les identifiants d'images (quand une image importée a dû changer d'identifiant). */
export function remapImages(p: Project, map: ReadonlyMap<string, string>): Project {
  const to = (id: string) => map.get(id) ?? id
  const bg = (b: Project['background']) => (b ? { ...b, imageId: to(b.imageId) } : null)
  return {
    ...p,
    background: bg(p.background),
    levels: p.levels.map((l) => ({ ...l, background: bg(l.background) })),
    products: p.products.map((x) => (x.imageId ? { ...x, imageId: to(x.imageId) } : x)),
  }
}

/** Remplace les identifiants de modèles 3D (quand un modèle importé a dû changer d'identifiant). */
export function remapModels(p: Project, map: ReadonlyMap<string, string>): Project {
  return { ...p, products: p.products.map((x) => (x.modelId && map.has(x.modelId) ? { ...x, modelId: map.get(x.modelId)! } : x)) }
}

/** Copie d'un projet sous un nouvel identifiant ; les images sont partagées (elles ne sont jamais modifiées). */
export function duplicateProject(p: Project, id: string, name: string, now: string): Project {
  return { ...structuredClone(p), id, name, updatedAt: now }
}

/** Nom de fichier sûr pour l'export : « Mon appartement » → « mon-appartement.monplan3d.json ». */
export function exportFileName(p: Project): string {
  const base =
    p.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || p.id
  return `${base}.monplan3d.json`
}
