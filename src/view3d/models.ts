/**
 * Modèles 3D personnels (étape 15) : lus une seule fois par identifiant, depuis le serveur local, avec le lecteur GLB
 * de three. Les fichiers ont été vérifiés à l'envoi (GLB autonome) : aucune autre ressource n'est demandée.
 */
import { useEffect, useState } from 'react'
import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

export type ModelState = { status: 'loading' } | { status: 'ready'; scene: THREE.Object3D; size: THREE.Vector3; center: THREE.Vector3; min: number } | { status: 'error' }

const cache = new Map<string, Promise<ModelState>>()

async function load(id: string): Promise<ModelState> {
  try {
    const res = await fetch(`/api/models/${encodeURIComponent(id)}`)
    if (!res.ok) return { status: 'error' }
    const data = await res.arrayBuffer()
    const gltf = await new GLTFLoader().parseAsync(data, '')
    const box = new THREE.Box3().setFromObject(gltf.scene)
    if (box.isEmpty()) return { status: 'error' }
    const size = box.getSize(new THREE.Vector3())
    if (!(size.x > 0 || size.y > 0 || size.z > 0)) return { status: 'error' }
    return { status: 'ready', scene: gltf.scene, size, center: box.getCenter(new THREE.Vector3()), min: box.min.y }
  } catch {
    return { status: 'error' }
  }
}

export function loadModel(id: string): Promise<ModelState> {
  let p = cache.get(id)
  if (!p) {
    p = load(id)
    cache.set(id, p)
  }
  return p
}

/** État du modèle : en cours de lecture, prêt, ou illisible (les formes simples restent alors affichées). */
export function useModel(id: string | null): ModelState | null {
  const [state, setState] = useState<{ id: string; s: ModelState } | null>(null)
  useEffect(() => {
    if (!id) return
    let alive = true
    void loadModel(id).then((s) => alive && setState({ id, s }))
    return () => {
      alive = false
    }
  }, [id])
  if (!id) return null
  return state?.id === id ? state.s : { status: 'loading' }
}

/**
 * Échelle unique (sans déformation) pour que le modèle tienne dans la boîte de l'objet (largeur × hauteur × profondeur, m).
 * Une dimension nulle du modèle (objet plat) est ignorée.
 */
export function fitScale(size: THREE.Vector3, w: number, h: number, d: number): number {
  const r = [size.x > 0 ? w / size.x : Infinity, size.y > 0 ? h / size.y : Infinity, size.z > 0 ? d / size.z : Infinity]
  const s = Math.min(...r)
  return Number.isFinite(s) ? s : 1
}
