/**
 * Produit reçu du bouton « → Mon Plan 3D » : gardé dans l'onglet (sessionStorage) le temps d'ouvrir un projet,
 * puis repris une seule fois par la fenêtre « Ajouter depuis un lien ».
 */
import type { CapturedPage } from '../core/pageCapture'

const PENDING = 'monplan3d:produit-recu'
const LAST_PROJECT = 'monplan3d:dernier-projet'
/** Signalé quand un produit arrive alors qu'un projet est déjà ouvert dans cet onglet. */
export const RECEIVED_EVENT = 'monplan3d:produit-recu'

export function keepReceived(page: CapturedPage): void {
  try {
    sessionStorage.setItem(PENDING, JSON.stringify(page))
  } catch {
    // Stockage plein ou refusé : le produit est perdu, l'utilisateur recliquera.
  }
  window.dispatchEvent(new Event(RECEIVED_EVENT))
}

export function hasReceived(): boolean {
  return sessionStorage.getItem(PENDING) !== null
}

/** Reprend le produit reçu, une seule fois. */
export function takeReceived(): CapturedPage | null {
  const raw = sessionStorage.getItem(PENDING)
  if (raw === null) return null
  sessionStorage.removeItem(PENDING)
  try {
    return JSON.parse(raw) as CapturedPage
  } catch {
    return null
  }
}

export function rememberProject(id: string): void {
  try {
    localStorage.setItem(LAST_PROJECT, id)
  } catch {
    // Préférence seulement.
  }
}

export function lastProject(): string | null {
  return localStorage.getItem(LAST_PROJECT)
}
