/**
 * Vérification d'un modèle 3D personnel (docs/ETAPES.md, étape 15) : un GLB autonome, lisible par le lecteur de three
 * sans décodeur supplémentaire et sans aucune sortie réseau. Logique pure : le serveur l'applique avant d'enregistrer.
 */
export const MAX_MODEL_BYTES = 50 * 1024 * 1024

/** Extensions qui exigent un décodeur à charger à part : refusées, l'application n'en embarque aucun. */
const NEEDS_DECODER = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_meshopt_compression', 'KHR_texture_basisu']

type Uri = { uri?: unknown }
type GltfJson = { asset?: { version?: unknown }; buffers?: Uri[]; images?: Uri[]; extensionsRequired?: unknown; extensionsUsed?: unknown }

export function checkGlb(bytes: Uint8Array): { ok: true } | { ok: false; reason: string } {
  const notGlb = { ok: false as const, reason: 'Ce fichier n’est pas un modèle GLB. Exporte ton modèle au format .glb (glTF binaire).' }
  if (bytes.length > MAX_MODEL_BYTES) return { ok: false, reason: 'Modèle trop lourd : 50 Mo au maximum.' }
  if (bytes.length < 20) return notGlb
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // En-tête : « glTF », version, longueur totale ; puis le premier bloc, de type JSON.
  if (view.getUint32(0, true) !== 0x46546c67) return notGlb
  if (view.getUint32(4, true) !== 2) return { ok: false, reason: 'Ce GLB est d’une ancienne version (glTF 1). Réexporte-le en glTF 2.' }
  if (view.getUint32(8, true) !== bytes.length) return { ok: false, reason: 'Ce fichier GLB est incomplet ou abîmé.' }
  const jsonLength = view.getUint32(12, true)
  if (view.getUint32(16, true) !== 0x4e4f534a || 20 + jsonLength > bytes.length) return notGlb
  let json: GltfJson
  try {
    json = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(20, 20 + jsonLength))) as GltfJson
  } catch {
    return { ok: false, reason: 'Ce fichier GLB est incomplet ou abîmé.' }
  }
  if (typeof json !== 'object' || json === null || typeof json.asset?.version !== 'string' || !json.asset.version.startsWith('2')) return notGlb
  // Tout doit être dans le fichier : ni fichier à côté (.bin, textures), ni adresse web.
  const outside = [...(json.buffers ?? []), ...(json.images ?? [])].some((x) => typeof x?.uri === 'string' && !x.uri.startsWith('data:'))
  if (outside) return { ok: false, reason: 'Ce modèle dépend d’autres fichiers ou d’adresses web. Exporte-le en un seul fichier .glb, textures comprises.' }
  const ext = [...(Array.isArray(json.extensionsRequired) ? json.extensionsRequired : []), ...(Array.isArray(json.extensionsUsed) ? json.extensionsUsed : [])]
  const decoder = NEEDS_DECODER.find((e) => ext.includes(e))
  if (decoder) return { ok: false, reason: `Ce modèle est compressé (${decoder}) : exporte-le sans compression Draco, Meshopt ni Basis.` }
  return { ok: true }
}

/** Un petit GLB valide (un triangle), pour les tests : `extra` est fusionné dans son JSON. */
export function tinyGlb(extra: Record<string, unknown> = {}): Uint8Array {
  // Trois sommets (x, y, z en float32) : un triangle de 1 m de côté, dans le plan vertical.
  const positions = new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0])
  const bin = new Uint8Array(positions.buffer)
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0 } }] }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 0] }],
    bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: bin.length }],
    buffers: [{ byteLength: bin.length }],
    ...extra,
  }
  let text = JSON.stringify(gltf)
  while (text.length % 4) text += ' '
  const json = new TextEncoder().encode(text)
  const total = 12 + 8 + json.length + 8 + bin.length
  const out = new Uint8Array(total)
  const v = new DataView(out.buffer)
  v.setUint32(0, 0x46546c67, true)
  v.setUint32(4, 2, true)
  v.setUint32(8, total, true)
  v.setUint32(12, json.length, true)
  v.setUint32(16, 0x4e4f534a, true)
  out.set(json, 20)
  v.setUint32(20 + json.length, bin.length, true)
  v.setUint32(24 + json.length, 0x004e4942, true)
  out.set(bin, 28 + json.length)
  return out
}
