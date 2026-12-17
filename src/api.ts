/** Appels au serveur local. Seul ce fichier parle au réseau, et uniquement à 127.0.0.1. */
import type { Project } from './core/schema'
import type { Library } from './core/library'
import type { PreviewResult } from './core/productImport'

export type VersionInfo = { version: string; savedAt: string; name: string | null; valid: boolean }

export type ProjectSummary = { id: string; name: string; updatedAt: string } | { id: string; invalid: true; errors: string[] }

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly details: string[] = [],
  ) {
    super(message)
  }
}

async function call<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response
  try {
    res = await fetch(path, init)
  } catch {
    throw new ApiError('Le serveur local ne répond pas. Vérifie que « npm run dev » tourne toujours.', 0)
  }
  const body = (await res.json().catch(() => ({}))) as { error?: string; details?: string[] }
  if (!res.ok) throw new ApiError(body.error ?? `Erreur ${res.status}`, res.status, body.details ?? [])
  return body as T
}

export const api = {
  /** Lecture d'une page produit par le serveur local : la seule sortie réseau de l'application, à la demande. */
  /** Page envoyée par le bouton « → Mon Plan 3D » : lue par le serveur local, sans requête vers le site. */
  parseProduct: (url: string, html: string) =>
    call<PreviewResult>('/api/products/parse', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url, html }) }),
  previewProduct: (url: string) =>
    call<PreviewResult>('/api/products/preview', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ url }) }),
  /** Photo d'un produit : seconde requête, faite seulement après validation par l'utilisateur. */
  productImage: (url: string) =>
    call<{ ok: true; id: string } | { ok: false; message: string }>('/api/products/image', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ url }),
    }),
  getImportSites: () => call<{ sites: string[] }>('/api/import-sites'),
  saveImportSites: (sites: string[]) =>
    call<{ sites: string[] }>('/api/import-sites', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sites }) }),
  getLibrary: () => call<Library>('/api/library'),
  saveLibrary: (library: Library) =>
    call<{ ok: true }>('/api/library', { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(library) }),
  list: () => call<ProjectSummary[]>('/api/projects'),
  get: (id: string) => call<Project>(`/api/projects/${encodeURIComponent(id)}`),
  save: (project: Project, keepalive = false) =>
    call<{ ok: true }>(`/api/projects/${encodeURIComponent(project.id)}`, {
      method: 'PUT',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(project),
      keepalive,
    }),
  uploadImage: (file: Blob) =>
    call<{ id: string }>('/api/images', { method: 'POST', headers: { 'content-type': file.type || 'application/octet-stream' }, body: file }),
  /** Modèle 3D personnel (.glb) : vérifié par le serveur avant d'être gardé. */
  uploadModel: (file: Blob) => call<{ id: string }>('/api/models', { method: 'POST', headers: { 'content-type': 'model/gltf-binary' }, body: file }),
  duplicate: (id: string) => call<{ ok: true; id: string }>(`/api/projects/${encodeURIComponent(id)}/duplicate`, { method: 'POST' }),
  exportUrl: (id: string) => `/api/projects/${encodeURIComponent(id)}/export`,
  importProject: (file: Blob) =>
    call<{ ok: true; id: string; renamed: boolean }>('/api/projects/import', { method: 'POST', headers: { 'content-type': 'application/json' }, body: file }),
  versions: (id: string) => call<VersionInfo[]>(`/api/projects/${encodeURIComponent(id)}/versions`),
  restore: (id: string, version: string) =>
    call<{ ok: true; name: string }>(`/api/projects/${encodeURIComponent(id)}/restore`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ version }),
    }),
  remove: (id: string) => call<{ ok: true }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
