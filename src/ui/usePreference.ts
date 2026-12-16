/**
 * Préférences d’affichage gardées par le navigateur, jamais dans le projet :
 * elles ne changent pas le plan et n'entrent pas dans l'historique annuler/rétablir.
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

/** Préférence d'affichage à choix fermé : une valeur inconnue (ancienne version, saisie à la main) revient à `initial`. */
export function useChoicePreference<T extends string>(key: string, choices: readonly T[], initial: T): [T, (v: T) => void] {
  const [value, setValue] = useState<T>(() => {
    try {
      const v = localStorage.getItem(PREFIX + key)
      return v !== null && (choices as readonly string[]).includes(v) ? (v as T) : initial
    } catch {
      return initial
    }
  })
  const set = (v: T) => {
    setValue(v)
    try {
      localStorage.setItem(PREFIX + key, v)
    } catch {
      // Stockage indisponible : la préférence vaut pour cette visite seulement.
    }
  }
  return [value, set]
}
