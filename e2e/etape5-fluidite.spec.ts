import { expect, test } from '@playwright/test'
import { CATALOG } from '../src/core/catalog'
import { createEmptyProject } from '../src/core/schema'

/** Logement fictif : grille de 5 × 5 pièces de 3 m (60 murs), 4 meubles par pièce (100 objets). */
function bigProject(id: string) {
  const p = createEmptyProject(id, 'Grand logement', '2026-12-15T10:00:00.000Z')
  const N = 5
  const S = 3000
  const node = (i: number, j: number) => `n${i}_${j}`
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) p.nodes.push({ id: node(i, j), x: i * S, y: j * S })
  let w = 0
  const wall = (a: string, b: string) =>
    p.walls.push({ id: `w${++w}`, a, b, thickness: 150, height: 2500, status: 'existing', structure: 'unknown', finishes: { existing: { left: null, right: null }, project: { left: null, right: null } } })
  for (let j = 0; j <= N; j++) for (let i = 0; i < N; i++) wall(node(i, j), node(i + 1, j))
  for (let i = 0; i <= N; i++) for (let j = 0; j < N; j++) wall(node(i, j), node(i, j + 1))
  const kinds = ['double-bed', 'sofa', 'table', 'bookcase', 'fridge', 'armchair', 'desk', 'plant']
  kinds.forEach((category, k) => {
    const c = CATALOG.find((x) => x.category === category)!
    p.products.push({ id: `p${k}`, name: c.name, category, width: c.width, depth: c.depth, height: c.height, price: null, priceDate: null, url: null, imageId: null, brand: null, color: c.color, modelId: null })
  })
  let n = 0
  for (let i = 0; i < N; i++)
    for (let j = 0; j < N; j++)
      for (let k = 0; k < 4; k++) {
        const pr = p.products[(i + j + k) % kinds.length]!
        p.items.push({ id: `i${++n}`, productId: pr.id, x: i * S + 800 + (k % 2) * 1400, y: j * S + 800 + Math.floor(k / 2) * 1400, elevation: 0, rotation: (k * 90) % 360, owned: false })
      }
  return p
}

test('la 3D reste fluide avec 60 murs et 100 objets', async ({ page }) => {
  const id = `fluidite-${Date.now().toString(36)}`
  const data = bigProject(id)
  expect(data.walls).toHaveLength(60)
  expect(data.items).toHaveLength(100)
  await page.goto('/')
  expect((await page.request.put(`/api/projects/${id}`, { data })).ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await page.getByTestId('view-project').click()
  await page.getByTestId('layout-3d').click()
  const canvas = page.getByTestId('view3d').locator('canvas')
  await expect(canvas).toBeVisible()
  await page.waitForTimeout(1000)
  const box = (await canvas.boundingBox())!

  // On tourne la vue pendant 3 s en comptant les images affichées.
  await page.evaluate(() => {
    const w = window as unknown as { frames3d: number[] }
    w.frames3d = []
    const tick = (t: number) => {
      w.frames3d.push(t)
      if (w.frames3d.length < 100000) requestAnimationFrame(tick)
    }
    requestAnimationFrame(tick)
  })
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.move(cx, cy)
  await page.mouse.down()
  const start = Date.now()
  let k = 0
  while (Date.now() - start < 3000) {
    await page.mouse.move(cx + Math.sin(k / 10) * 200, cy + Math.cos(k / 13) * 60)
    k++
  }
  await page.mouse.up()
  const stats = await page.evaluate(() => {
    const f = (window as unknown as { frames3d: number[] }).frames3d
    const gaps = f.slice(1).map((t, i) => t - f[i]!)
    gaps.sort((a, b) => a - b)
    return { fps: (f.length - 1) / ((f[f.length - 1]! - f[0]!) / 1000), p95: gaps[Math.floor(gaps.length * 0.95)]! }
  })
  console.log(`Fluidité : ${stats.fps.toFixed(1)} images/s, 95 % des images en moins de ${stats.p95.toFixed(1)} ms`)
  await page.screenshot({ path: 'test-results/etape5-fluidite.png' })
  expect(stats.fps).toBeGreaterThan(30)
})
