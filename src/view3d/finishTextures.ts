/**
 * Motifs des revêtements, dessinés par le code dans un canevas (aucune image chargée, aucun fichier extérieur).
 * Chaque motif est en niveaux de gris clairs : la teinte choisie le colore (couleur du matériau × motif).
 * Les coordonnées de texture sont en mètres ; `size` est la taille réelle couverte par un motif.
 */
import * as THREE from 'three'
import type { Finish, FinishKind } from '../core/schema'
import type { Surface } from '../core/finishes'

const PX = 512

/** Tirage pseudo-aléatoire reproductible : le même motif à chaque ouverture. */
function rng(seed: number) {
  return () => {
    seed |= 0
    seed = (seed + 0x6d2b79f5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const grey = (v: number) => {
  const c = Math.max(0, Math.min(255, Math.round(v * 255)))
  return `rgb(${c},${c},${c})`
}

/** Grain fin : petits points plus ou moins clairs. */
function speckle(g: CanvasRenderingContext2D, rand: () => number, count: number, size: number, lo: number, hi: number) {
  for (let i = 0; i < count; i++) {
    g.fillStyle = grey(lo + (hi - lo) * rand())
    g.fillRect(rand() * PX, rand() * PX, size, size)
  }
}

type Pattern = { size: number; draw: (g: CanvasRenderingContext2D, rand: () => number) => void }

/** Carreaux de `n` × `n` par motif, joints de `joint` pixels. */
const tiles = (n: number, joint: number): Pattern['draw'] => (g, rand) => {
  g.fillStyle = grey(0.72)
  g.fillRect(0, 0, PX, PX)
  const step = PX / n
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      g.fillStyle = grey(0.95 + 0.05 * rand())
      g.fillRect(i * step + joint / 2, j * step + joint / 2, step - joint, step - joint)
    }
  g.globalAlpha = 0.25
  speckle(g, rand, 3000, 2, 0.88, 1)
  g.globalAlpha = 1
}

const PATTERNS: Partial<Record<`${Surface}:${FinishKind}`, Pattern>> = {
  // Lames de 16 cm, longueurs variées et décalées.
  'floor:parquet': {
    size: 1.6,
    draw: (g, rand) => {
      const rows = 10
      const h = PX / rows
      for (let r = 0; r < rows; r++) {
        let x = -rand() * PX * 0.5
        while (x < PX) {
          const w = PX * (0.3 + 0.45 * rand())
          const base = 0.8 + 0.2 * rand()
          g.fillStyle = grey(base)
          g.fillRect(x, r * h, w, h)
          // Veines du bois, dans le sens de la lame.
          g.globalAlpha = 0.18
          for (let k = 0; k < 6; k++) {
            g.fillStyle = grey(base - 0.15 - 0.1 * rand())
            g.fillRect(x, r * h + rand() * h, w, 1 + rand() * 1.5)
          }
          g.globalAlpha = 1
          g.fillStyle = grey(0.55)
          g.fillRect(x, r * h, 2, h)
          x += w
        }
        g.fillStyle = grey(0.55)
        g.fillRect(0, r * h, PX, 2)
      }
    },
  },
  // Carreaux de 60 × 60 cm.
  'floor:tile': { size: 1.2, draw: tiles(2, 6) },
  // Béton ciré : nuages doux.
  'floor:concrete': {
    size: 2,
    draw: (g, rand) => {
      g.fillStyle = grey(0.93)
      g.fillRect(0, 0, PX, PX)
      for (let i = 0; i < 90; i++) {
        const x = rand() * PX
        const y = rand() * PX
        const r = 20 + rand() * 70
        const grad = g.createRadialGradient(x, y, 0, x, y, r)
        grad.addColorStop(0, `rgba(${rand() < 0.5 ? '255,255,255' : '150,150,150'},0.12)`)
        grad.addColorStop(1, 'rgba(128,128,128,0)')
        g.fillStyle = grad
        g.fillRect(x - r, y - r, 2 * r, 2 * r)
      }
      speckle(g, rand, 4000, 1, 0.8, 1)
    },
  },
  // Moquette : grain serré.
  'floor:carpet': {
    size: 0.5,
    draw: (g, rand) => {
      g.fillStyle = grey(0.9)
      g.fillRect(0, 0, PX, PX)
      speckle(g, rand, 40000, 2, 0.72, 1)
    },
  },
  // Faïence de 20 × 20 cm.
  'wall:tile': { size: 0.6, draw: tiles(3, 5) },
  // Lambris : lames verticales de 10 cm, rainurées.
  'wall:wood': {
    size: 0.6,
    draw: (g, rand) => {
      const n = 6
      const w = PX / n
      for (let i = 0; i < n; i++) {
        const base = 0.84 + 0.14 * rand()
        g.fillStyle = grey(base)
        g.fillRect(i * w, 0, w, PX)
        g.globalAlpha = 0.18
        for (let k = 0; k < 8; k++) {
          g.fillStyle = grey(base - 0.2 * rand())
          g.fillRect(i * w + rand() * w, 0, 1 + rand() * 1.5, PX)
        }
        g.globalAlpha = 1
        g.fillStyle = grey(0.5)
        g.fillRect(i * w, 0, 3, PX)
      }
    },
  },
}

const textures = new Map<string, THREE.CanvasTexture | null>()

/** Texture d'une matière (partagée, jamais libérée : il y en a au plus six). `null` : couleur unie. */
export function finishTexture(surface: Surface, kind: FinishKind): THREE.CanvasTexture | null {
  const key = `${surface}:${kind}` as const
  if (textures.has(key)) return textures.get(key)!
  const pattern = PATTERNS[key]
  let tex: THREE.CanvasTexture | null = null
  if (pattern && typeof document !== 'undefined') {
    const canvas = document.createElement('canvas')
    canvas.width = canvas.height = PX
    const g = canvas.getContext('2d')
    if (g) {
      pattern.draw(g, rng(key.length * 7919 + kind.charCodeAt(0)))
      tex = new THREE.CanvasTexture(canvas)
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping
      tex.repeat.set(1 / pattern.size, 1 / pattern.size)
      tex.colorSpace = THREE.SRGBColorSpace
      tex.anisotropy = 4
    }
  }
  textures.set(key, tex)
  return tex
}

const ROUGHNESS: Partial<Record<FinishKind, number>> = { paint: 0.9, parquet: 0.7, tile: 0.35, concrete: 0.75, carpet: 1, wood: 0.75 }

/** Matériau d'un revêtement ; à libérer par l'appelant (la texture, partagée, ne l'est pas). */
export function finishMaterial(surface: Surface, f: Finish): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: f.color, map: finishTexture(surface, f.kind), roughness: ROUGHNESS[f.kind] ?? 0.9 })
}
