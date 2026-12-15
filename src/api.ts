/** Appels au serveur local. Seul ce fichier parle au réseau, et uniquement à 127.0.0.1. */
import type { Project } from './core/schema'
import type { Library } from './core/library'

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
  remove: (id: string) => call<{ ok: true }>(`/api/projects/${encodeURIComponent(id)}`, { method: 'DELETE' }),
}
