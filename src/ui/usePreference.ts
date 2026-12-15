/**
 * Préférence d'affichage (oui / non) gardée par le navigateur, jamais dans le projet :
 * elle ne change pas le plan et n'entre pas dans l'historique annuler/rétablir.
 */
import { useState } from 'react'

const PREFIX = 'mon-plan-3d:'

export function usePreference(key: string, initial: boolean): [boolean, (v: boolean) => void] {
  const [value, setValue] = useState(() => {
    try {
      const v = localStorage.getItem(PREFIX + key)
      return v === null ? initial : v === '1'
    } catch {
      return initial
    }
  })
  const set = (v: boolean) => {
    setValue(v)
    try {
      localStorage.setItem(PREFIX + key, v ? '1' : '0')
    } catch {
      // Stockage indisponible : la préférence vaut pour cette visite seulement.
    }
  }
  return [value, set]
}
