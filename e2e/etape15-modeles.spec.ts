import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function screenOf(page: Page, x: number, y: number) {
  const svg = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await svg.boundingBox())!
  const t = await svg.locator('> g').first().getAttribute('transform')
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t!)!
  return { x: box.x + Number(m[1]) + x * Number(m[3]), y: box.y + Number(m[2]) + y * Number(m[3]) }
}

/**
 * GLB d'un « fauteuil » simple, fait pour le test : une assise et un dossier rouges (deux pavés), 1 × 1 × 1 unité,
 * avec normales, pour qu'il se distingue des formes simples de l'application.
 */
function armchairGlb(): Buffer {
  const pos: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const box = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
    const faces: [number[], number[][]][] = [
      [
        [1, 0, 0],
        [
          [x1, y0, z0],
          [x1, y1, z0],
          [x1, y1, z1],
          [x1, y0, z1],
        ],
      ],
      [
        [-1, 0, 0],
        [
          [x0, y0, z1],
          [x0, y1, z1],
          [x0, y1, z0],
          [x0, y0, z0],
        ],
      ],
      [
        [0, 1, 0],
        [
          [x0, y1, z0],
          [x0, y1, z1],
          [x1, y1, z1],
          [x1, y1, z0],
        ],
      ],
      [
        [0, -1, 0],
        [
          [x0, y0, z1],
          [x0, y0, z0],
          [x1, y0, z0],
          [x1, y0, z1],
        ],
      ],
      [
        [0, 0, 1],
        [
          [x0, y0, z1],
          [x1, y0, z1],
          [x1, y1, z1],
          [x0, y1, z1],
        ],
      ],
      [
        [0, 0, -1],
        [
          [x1, y0, z0],
          [x0, y0, z0],
          [x0, y1, z0],
          [x1, y1, z0],
        ],
      ],
    ]
    for (const [n, quad] of faces) {
      const base = pos.length / 3
      for (const v of quad) {
        pos.push(...v)
        nor.push(...n)
      }
      idx.push(base, base + 1, base + 2, base, base + 2, base + 3)
    }
  }
  box(0, 0, 0, 1, 0.45, 1) // assise
  box(0, 0.45, 0, 1, 1, 0.25) // dossier
  const p = Buffer.from(new Float32Array(pos).buffer)
  const n = Buffer.from(new Float32Array(nor).buffer)
  const i = Buffer.from(new Uint16Array(idx).buffer)
  const pad = (b: Buffer) => Buffer.concat([b, Buffer.alloc((4 - (b.length % 4)) % 4)])
  const bin = pad(Buffer.concat([p, n, pad(i)]))
  const gltf = {
    asset: { version: '2.0' },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0 }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.75, 0.12, 0.1, 1], metallicFactor: 0, roughnessFactor: 0.8 } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: pos.length / 3, type: 'VEC3', min: [0, 0, 0], max: [1, 1, 1] },
      { bufferView: 1, componentType: 5126, count: nor.length / 3, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: idx.length, type: 'SCALAR' },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: p.length },
      { buffer: 0, byteOffset: p.length, byteLength: n.length },
      { buffer: 0, byteOffset: p.length + n.length, byteLength: i.length },
    ],
    buffers: [{ byteLength: bin.length }],
  }
  let text = JSON.stringify(gltf)
  while (text.length % 4) text += ' '
  const json = Buffer.from(text)
  const header = Buffer.alloc(12)
  header.writeUInt32LE(0x46546c67, 0)
  header.writeUInt32LE(2, 4)
  header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8)
  const chunk = (data: Buffer, type: number) => {
    const h = Buffer.alloc(8)
    h.writeUInt32LE(data.length, 0)
    h.writeUInt32LE(type, 4)
    return Buffer.concat([h, data])
  }
  return Buffer.concat([header, chunk(json, 0x4e4f534a), chunk(bin, 0x004e4942)])
}

test('modèle 3D personnel : choisi pour un objet, vu en 3D, refusé s’il n’est pas autonome, retiré', async ({ page }) => {
  const id = `modeles-${Date.now().toString(36)}`
  const p = JSON.parse(readFileSync('fixtures/appartement-test.json', 'utf8'))
  mkdirSync('test-results/e2e-data/projects', { recursive: true })
  writeFileSync(`test-results/e2e-data/projects/${id}.json`, JSON.stringify({ ...p, id, name: 'Modèles 3D' }))
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Modèles 3D')
  await page.getByRole('button', { name: 'Projet', exact: true }).click()

  // Le canapé (i1, en 1 200 ; 600).
  const at = await screenOf(page, 1200, 600)
  await page.mouse.click(at.x, at.y)
  await expect(page.getByTestId('item-properties')).toBeVisible()
  const field = page.getByTestId('item-model')
  await expect(field).toContainText('Choisir un fichier .glb')

  // Un fichier qui n'est pas un GLB, puis un GLB qui irait chercher une texture sur le web : refusés, rien ne change.
  await page.getByTestId('item-model-file').setInputFiles({ name: 'photo.glb', mimeType: 'model/gltf-binary', buffer: Buffer.from('89504e470d0a1a0a', 'hex') })
  await expect(page.locator('.toast, [role="status"]').filter({ hasText: 'Modèle refusé' }).first()).toBeVisible()
  await expect(field).toContainText('Choisir un fichier .glb')
  const web = armchairGlb()
  // Même fauteuil, mais dont la texture serait à télécharger : on remplace le JSON par une version avec une image externe.
  const json = JSON.parse(web.subarray(20, 20 + web.readUInt32LE(12)).toString())
  json.images = [{ uri: 'https://exemple.test/tissu.jpg' }]
  let text = JSON.stringify(json)
  while (text.length % 4) text += ' '
  const rest = web.subarray(20 + web.readUInt32LE(12))
  const head = Buffer.alloc(20)
  head.writeUInt32LE(0x46546c67, 0)
  head.writeUInt32LE(2, 4)
  head.writeUInt32LE(20 + text.length + rest.length, 8)
  head.writeUInt32LE(text.length, 12)
  head.writeUInt32LE(0x4e4f534a, 16)
  await page.getByTestId('item-model-file').setInputFiles({ name: 'web.glb', mimeType: 'model/gltf-binary', buffer: Buffer.concat([head, Buffer.from(text), rest]) })
  await expect(page.getByText(/adresses web/).first()).toBeVisible()
  await expect(field).toContainText('Choisir un fichier .glb')

  // Le fauteuil rouge : accepté, lu, à l'échelle de l'objet.
  await page.getByTestId('item-model-file').setInputFiles({ name: 'fauteuil.glb', mimeType: 'model/gltf-binary', buffer: armchairGlb() })
  await expect(page.getByTestId('item-model-status')).toContainText('Modèle personnel', { timeout: 10000 })

  await page.getByRole('button', { name: '2D+3D' }).click()
  await page.waitForTimeout(1200)
  await page.screenshot({ path: 'test-results/etape15-3d.png' })

  // Enregistré : la fiche produit porte son modèle ; le budget ne change pas.
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  const saved = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  expect(saved.schemaVersion).toBe(6)
  const modelId = saved.products[0].modelId
  expect(modelId).toMatch(/^[a-f0-9]{24}$/)
  expect(saved.products.slice(1).map((x: { modelId: string | null }) => x.modelId)).toEqual([null, null, null])
  const glb = await page.request.get(`/api/models/${modelId}`)
  expect(glb.headers()['content-type']).toBe('model/gltf-binary')

  // Export : le modèle est dans le fichier.
  const file = await page.request.get(`/api/projects/${id}/export`).then((r) => r.json())
  expect(file.models.map((m: { id: string }) => m.id)).toEqual([modelId])

  // Retirer le modèle : retour aux formes simples.
  await page.getByTestId('item-model-remove').click()
  await expect(field).toContainText('Choisir un fichier .glb')
  await page.waitForTimeout(600)
  await page.screenshot({ path: 'test-results/etape15-3d-retire.png' })

  // Un modèle illisible (fichier disparu) : formes simples, et un message dans les propriétés.
  const broken = { ...p, id: `${id}-b`, name: 'Modèle perdu', products: p.products.map((x: object, k: number) => (k === 1 ? { ...x, modelId: 'a'.repeat(24) } : x)) }
  writeFileSync(`test-results/e2e-data/projects/${id}-b.json`, JSON.stringify(broken))
  await page.goto(`/#/projet/${id}-b`)
  await expect(page.getByTestId('project-name')).toHaveText('Modèle perdu')
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await page.getByRole('button', { name: '2D', exact: true }).click()
  const bed = await screenOf(page, 7050, 1300)
  await page.mouse.click(bed.x, bed.y)
  await expect(page.getByTestId('item-model-status')).toContainText('Modèle illisible')
})
