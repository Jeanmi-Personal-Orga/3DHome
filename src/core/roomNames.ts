/**
 * Noms des pièces lus sur l'image du plan (docs/ETAPES.md, étape 16). La reconnaissance du texte est faite ailleurs
 * (navigateur) ; ici, logique pure : reconnaître un nom de pièce dans un texte mal lu, et le rattacher à une pièce.
 */
import type { Vec } from './geometry'
import { computeRooms, pointInPolygon, setRoomName, type Room } from './rooms'
import type { Project } from './schema'
import type { Result } from './walls'
import type { Background } from './background'

/** Noms reconnus, sous leur forme affichée. Les variantes (pluriels, abréviations) mènent à l'un d'eux. */
export const ROOM_NAMES = [
  'Séjour',
  'Salon',
  'Salle à manger',
  'Cuisine',
  'Chambre',
  'Salle de bain',
  'Salle d’eau',
  'WC',
  'Entrée',
  'Dégagement',
  'Couloir',
  'Bureau',
  'Cellier',
  'Buanderie',
  'Dressing',
  'Placard',
  'Rangement',
  'Balcon',
  'Terrasse',
  'Loggia',
  'Garage',
  'Cave',
  'Grenier',
  'Palier',
  'Hall',
  'Débarras',
  'Mezzanine',
  'Véranda',
] as const

/** Abréviations courantes sur les plans, après mise en forme (minuscules, sans accents ni points). */
const ABBREVIATIONS: Record<string, string> = {
  sdb: 'Salle de bain',
  sde: 'Salle d’eau',
  wc: 'WC',
  sej: 'Séjour',
  ch: 'Chambre',
  chb: 'Chambre',
  cuis: 'Cuisine',
  sam: 'Salle à manger',
  degt: 'Dégagement',
  dgt: 'Dégagement',
  pl: 'Placard',
  plac: 'Placard',
  rgt: 'Rangement',
  dress: 'Dressing',
  sal: 'Salon',
  sejour: 'Séjour',
  'salle de bains': 'Salle de bain',
  'salle d eau': 'Salle d’eau',
  'salle a manger': 'Salle à manger',
  'sejour salon': 'Séjour',
  'sejour cuisine': 'Séjour',
  'cuisine ouverte': 'Cuisine',
  toilettes: 'WC',
  toilette: 'WC',
  chambres: 'Chambre',
}

/** Minuscules, sans accents, apostrophes et ponctuation remplacées par des espaces. */
export function normalizeText(s: string): string {
  return (
    s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      // Nombre décimal (surface, cote) : d'un seul tenant, pour ne pas passer pour un numéro de pièce.
      .replace(/(\d)[.,](\d)/g, '$1$2')
      .replace(/[’'`´.,:;/\\\-_()[\]|"«»]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
  )
}

/** Distance d'édition, une inversion de deux lettres voisines comptant pour une erreur. */
function distance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array<number>(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) d[0]![j] = j
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i]![j] = Math.min(d[i - 1]![j]! + 1, d[i]![j - 1]! + 1, d[i - 1]![j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
      // Deux lettres voisines inversées : une seule erreur.
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i]![j] = Math.min(d[i]![j]!, d[i - 2]![j - 2]! + 1)
    }
  return d[a.length]![b.length]!
}

const KNOWN = new Map<string, string>([...ROOM_NAMES.map((n) => [normalizeText(n), n] as const), ...Object.entries(ABBREVIATIONS)])

/** Nom connu pour un texte déjà mis en forme : exact, sinon à une lettre près (deux pour un mot long). */
function known(t: string): string | null {
  const exact = KNOWN.get(t)
  if (exact) return exact
  if (t.length < 5) return null
  let best: { d: number; name: string } | null = null
  for (const [k, name] of KNOWN) {
    if (k.length < 5) continue
    const d = distance(t, k)
    const max = Math.min(t.length, k.length) >= 9 ? 2 : 1
    if (d <= max && (!best || d < best.d)) best = { d, name }
  }
  return best?.name ?? null
}

/**
 * Nom de pièce reconnu dans un texte lu (une ligne), avec son numéro éventuel : « CH. 2 » → « Chambre 2 »,
 * « Sejuor » → « Séjour ». `null` pour une surface, une cote ou un texte inconnu.
 */
export function matchRoomName(text: string): string | null {
  const words = normalizeText(text).split(' ').filter(Boolean)
  if (words.length === 0) return null
  // Le plus long groupe de mots qui donne un nom connu, puis un numéro (1 à 2 chiffres) juste après.
  for (let len = Math.min(3, words.length); len >= 1; len--)
    for (let i = 0; i + len <= words.length; i++) {
      const group = words.slice(i, i + len)
      // « W.C. », « S.d.B. » : lettres séparées par des points, recollées.
      const name = known(group.join(' ')) ?? (len > 1 && group.every((w) => w.length === 1) ? known(group.join('')) : null)
      if (!name) continue
      const next = words[i + len]
      return next && /^\d{1,2}$/.test(next) ? `${name} ${next}` : name
    }
  // Mot collé à son numéro : « CH2 », « Chambre1 ».
  for (const w of words) {
    const m = /^([a-z]+)(\d{1,2})$/.exec(w)
    const name = m && known(m[1]!)
    if (name) return `${name} ${m[2]}`
  }
  return null
}

/** Mot lu sur l'image : texte, confiance (0 à 100) et rectangle en pixels de l'image d'origine. */
export type OcrWord = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } }
export type OcrLine = { words: OcrWord[] }

export type RoomNameProposal = {
  roomKey: string
  polygon: Vec[]
  /** Point de la pièce où écrire le nom : là où l'application l'affiche d'habitude, pas sur le texte de l'image. */
  at: Vec
  name: string
  /** Nom actuel de la pièce, `null` si elle n'en a pas. */
  current: string | null
}

/** Confiance minimale d'un mot lu ; en dessous, c'est le plus souvent un trait ou une hachure. */
export const MIN_CONFIDENCE = 45

/**
 * Propositions de noms : pour chaque ligne lue, ses mots situés dans une même pièce forment un texte ; s'il donne un nom
 * connu, il est proposé pour cette pièce (le texte le plus sûr l'emporte s'il y en a plusieurs). Une pièce qui porte
 * déjà ce nom n'est pas proposée.
 */
export function proposeRoomNames(rooms: Room[], lines: OcrLine[], bg: Pick<Background, 'mmPerPixel' | 'x' | 'y'>): RoomNameProposal[] {
  const toPlan = (px: number, py: number): Vec => ({ x: bg.x + px * bg.mmPerPixel, y: bg.y + py * bg.mmPerPixel })
  const best = new Map<string, { score: number; proposal: RoomNameProposal }>()
  for (const line of lines) {
    const byRoom = new Map<Room, OcrWord[]>()
    for (const w of line.words) {
      if (w.confidence < MIN_CONFIDENCE || !w.text.trim()) continue
      const c = toPlan((w.bbox.x0 + w.bbox.x1) / 2, (w.bbox.y0 + w.bbox.y1) / 2)
      const room = rooms.find((r) => pointInPolygon(c, r.polygon))
      if (room) byRoom.set(room, [...(byRoom.get(room) ?? []), w])
    }
    for (const [room, words] of byRoom) {
      const name = matchRoomName(words.map((w) => w.text).join(' '))
      if (!name) continue
      const current = room.label?.name.trim() || null
      if (current === name) continue
      const score = Math.min(...words.map((w) => w.confidence)) + name.length / 100
      const prev = best.get(room.key)
      if (!prev || score > prev.score) best.set(room.key, { score, proposal: { roomKey: room.key, polygon: room.polygon, at: room.anchor, name, current } })
    }
  }
  return [...best.values()].map((b) => b.proposal)
}

/** Nomme plusieurs pièces en une seule opération (un seul Ctrl+Z). Refusé en entier si une pièce n'existe plus ou ne peut pas être nommée. */
export function applyRoomNames(p: Project, proposals: Pick<RoomNameProposal, 'roomKey' | 'polygon' | 'at' | 'name'>[]): Result<{ count: number }> {
  // Les pièces ont pu changer depuis la lecture (murs, niveau, vue) : chaque proposition doit désigner une pièce qui existe encore.
  const keys = new Set([...computeRooms(p, 'existing'), ...computeRooms(p, 'project')].map((r) => r.key))
  if (proposals.some((x) => !keys.has(x.roomKey))) return { ok: false, reason: 'Les pièces ont changé depuis la lecture de l’image. Relis les noms sur l’image.' }
  let q = p
  for (const x of proposals) {
    const r = setRoomName(q, x.polygon, x.name, x.at)
    if (!r.ok) return r
    q = r.project
  }
  return { ok: true, project: q, value: { count: proposals.length } }
}

/** Zone à lire, en pixels de l'image : `left`, `top`, `width`, `height` entiers. */
export type ImageRect = { left: number; top: number; width: number; height: number }

/**
 * Zones de l'image à lire, une par pièce : le rectangle du contour de la pièce, réduit de la demi-épaisseur des murs
 * (plus 2 px) pour ne pas lire les murs eux-mêmes, et limité à l'image. Une zone de moins de 12 px de côté est ignorée.
 */
export function roomRects(rooms: Room[], bg: Pick<Background, 'mmPerPixel' | 'x' | 'y'>, imageWidth: number, imageHeight: number, wallThickness: number): ImageRect[] {
  const inset = wallThickness / 2 / bg.mmPerPixel + 2
  const rects: ImageRect[] = []
  for (const r of rooms) {
    const xs = r.polygon.map((v) => (v.x - bg.x) / bg.mmPerPixel)
    const ys = r.polygon.map((v) => (v.y - bg.y) / bg.mmPerPixel)
    const left = Math.max(0, Math.ceil(Math.min(...xs) + inset))
    const top = Math.max(0, Math.ceil(Math.min(...ys) + inset))
    const right = Math.min(imageWidth, Math.floor(Math.max(...xs) - inset))
    const bottom = Math.min(imageHeight, Math.floor(Math.max(...ys) - inset))
    if (right - left >= 12 && bottom - top >= 12) rects.push({ left, top, width: right - left, height: bottom - top })
  }
  return rects
}
