import { expect, test, type Page } from '@playwright/test'

type Furnish = 'keep' | 'empty'

/** Ouvre l'appartement de test ; `empty` retire ses meubles pour partir de pièces vides. */
async function openExample(page: Page, furnish: Furnish = 'keep') {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `exemple-e5-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`
  const data = furnish === 'empty' ? { ...fixture, id, items: [], products: [] } : { ...fixture, id }
  const r = await page.request.put(`/api/projects/${id}`, { data })
  expect(r.ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Appartement de test')
  await page.getByTestId('view-project').click()
  return id
}

/** Point du plan (mm) → position à l'écran, d'après la transformation du dessin SVG. */
async function screenOf(page: Page, x: number, y: number) {
  const svg = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await svg.boundingBox())!
  const t = await svg.locator('> g').first().getAttribute('transform')
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t!)!
  const [ox, oy, s] = [Number(m[1]), Number(m[2]), Number(m[3])]
  return { x: box.x + ox + x * s, y: box.y + oy + y * s }
}

async function clickPlan(page: Page, x: number, y: number) {
  const p = await screenOf(page, x, y)
  await page.mouse.move(p.x, p.y)
  await page.mouse.click(p.x, p.y)
}

const money = (s: string | null) => (s ?? '').replace(/[\u202f\u00a0]/g, ' ')

async function openFold(page: Page, id: string) {
  const head = page.getByTestId(`fold-${id}`)
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
}

test('je pose une cuisine et une chambre ; aucun prix inventé ; un seul Ctrl+Z retire l’ensemble', async ({ page }) => {
  await openExample(page, 'empty')
  const items = page.locator('[data-item-id]')

  // Cuisine en ligne contre le mur du haut du séjour.
  await openFold(page, 'catalog-sets')
  await page.getByTestId('catalog-set-kitchen-line').click()
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'false')
  const p = await screenOf(page, 2500, 400)
  await page.mouse.move(p.x, p.y)
  await expect(page.getByTestId('place-ghost')).toHaveCount(8)
  await page.mouse.click(p.x, p.y)
  await expect(items).toHaveCount(8)
  await expect(page.locator('[data-conflict="true"]')).toHaveCount(0)

  // Lit double contre le mur de droite de la chambre : il s'aligne dos au mur.
  await openFold(page, 'catalog-bedroom')
  await page.getByTestId('catalog-double-bed').click()
  await clickPlan(page, 7700, 2000)
  await expect(items).toHaveCount(9)
  await expect(page.getByTestId('item-properties')).toBeVisible()
  await expect(page.locator('#item-rotation')).toHaveValue('90')
  await expect(page.getByTestId('item-conflict')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/etape5-plan.png' })

  // Aucun prix inventé : chaque produit générique attend son prix.
  await page.getByTestId('tab-budget').click()
  // L'appartement de test a déjà 480 € de travaux ; le mobilier ne doit rien y ajouter.
  await expect(page.getByTestId('budget-missing')).toHaveText('Total provisoire : 7 prix à renseigner.')
  await expect.poll(async () => money(await page.getByTestId('budget-furniture').textContent())).toBe('0,00 €')

  // Un seul Ctrl+Z retire le lit, un second toute la cuisine.
  await page.keyboard.press('Control+z')
  await expect(items).toHaveCount(8)
  await page.keyboard.press('Control+z')
  await expect(items).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(items).toHaveCount(8)

  // La 3D montre les meubles.
  await page.getByTestId('layout-split').click()
  await expect(page.getByTestId('view3d').locator('canvas')).toBeVisible()
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape5-3d.png' })
})

test('changer les dimensions d’un objet ne modifie pas les autres ; « Je l’ai déjà » le retire du total', async ({ page }) => {
  await openExample(page, 'empty')
  await openFold(page, 'catalog-kitchen')
  await page.getByTestId('catalog-chair').click()
  await clickPlan(page, 2000, 3000)
  await page.keyboard.press('Control+d')
  await expect(page.locator('[data-item-id]')).toHaveCount(2)

  // La copie est sélectionnée : on l'élargit à 60 cm.
  await page.locator('#item-width').fill('0,6')
  await page.locator('#item-width').press('Enter')
  await expect(page.locator('#item-width')).toHaveValue('0,6')
  await page.getByTestId('item-i1').click({ force: true })
  await expect(page.locator('#item-width')).toHaveValue('0,45')
  // Les deux chaises gardent chacune leur largeur, sans se chevaucher.
  await expect(page.locator('[data-conflict="true"]')).toHaveCount(0)

  // Prix de la chaise d'origine : 49 €, puis « Je l'ai déjà ».
  await page.getByTestId('item-price').fill('49')
  await page.getByTestId('item-price').press('Enter')
  // Le total contient déjà les 480 € de travaux de l'appartement de test.
  await expect.poll(async () => money(await page.getByTestId('status-total').textContent())).toContain('529,00 €')
  await page.getByTestId('item-owned').check()
  await expect.poll(async () => money(await page.getByTestId('status-total').textContent())).toContain('480,00 €')
})

test('un ensemble posé sur un meuble existant est signalé, sans être bloqué', async ({ page }) => {
  await openExample(page)
  await openFold(page, 'catalog-sets')
  await page.getByTestId('catalog-set-kitchen-line').click()
  await clickPlan(page, 2500, 400)
  await expect(page.locator('[data-item-id]')).toHaveCount(4 + 8)
  await expect(page.getByTestId('item-conflict-i1')).toBeVisible()
  await expect(page.getByTestId('item-conflict-i5')).toBeVisible()
  await page.screenshot({ path: 'test-results/etape5-conflit.png' })
})

test('panneau de gauche : sections repliables, retenues après rechargement ; raccourcis actifs même section fermée', async ({ page }) => {
  await openExample(page)
  const tools = page.getByTestId('fold-tools')
  await expect(tools).toHaveAttribute('aria-expanded', 'true')
  await tools.click()
  await expect(tools).toHaveAttribute('aria-expanded', 'false')
  await expect(page.getByTestId('tool-wall')).toBeHidden()
  await page.reload()
  await expect(page.getByTestId('fold-tools')).toHaveAttribute('aria-expanded', 'false')
  await page.keyboard.press('m')
  await expect(page.getByTestId('tool-wall')).toHaveAttribute('aria-pressed', 'true')

  // Clavier : Entrée rouvre la section.
  await page.getByTestId('fold-tools').focus()
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('tool-wall')).toBeVisible()

  // La recherche ouvre la catégorie qui contient le résultat.
  await page.locator('#catalog-search').fill('lit dou')
  await expect(page.getByTestId('catalog-double-bed')).toBeVisible()
  await expect(page.getByTestId('catalog-sink')).toHaveCount(0)
})

test('valider une longueur puis cliquer sur un autre mur ne modifie pas cet autre mur', async ({ page }) => {
  await openExample(page)
  await page.getByTestId('view-existing').click()
  await page.getByTestId('wall-w8').click()
  await expect(page.locator('#wall-length')).toHaveValue('4')
  await page.locator('#wall-thickness').fill('0,12')
  await page.locator('#wall-thickness').press('Enter')
  await page.getByTestId('wall-w10').click()
  await expect(page.getByRole('heading', { name: 'Mur w10' })).toBeVisible()
  await expect(page.locator('#wall-thickness')).toHaveValue('0,1')
  await expect(page.locator('#wall-length')).toHaveValue('3,2')
})

test('un meuble s’aligne contre un mur en biais', async ({ page }) => {
  const id = `biais-${Date.now().toString(36)}`
  const { createEmptyProject } = await import('../src/core/schema')
  const data = createEmptyProject(id, 'Mur en biais', '2026-12-15T10:00:00.000Z')
  // Triangle : un mur en biais de (0, 0) à (8000, 6000), soit environ 36,87°.
  data.nodes.push({ id: 'n1', x: 0, y: 0 }, { id: 'n2', x: 8000, y: 6000 }, { id: 'n3', x: 0, y: 6000 })
  for (const [w, a, b] of [['w1', 'n1', 'n2'], ['w2', 'n2', 'n3'], ['w3', 'n3', 'n1']] as const)
    data.walls.push({ id: w, a, b, thickness: 200, height: 2500, status: 'existing', structure: 'unknown', finishes: { existing: { left: null, right: null }, project: { left: null, right: null } } })
  await page.goto('/')
  expect((await page.request.put(`/api/projects/${id}`, { data })).ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await page.getByTestId('view-project').click()
  await openFold(page, 'catalog-living')
  await page.getByTestId('catalog-sofa').click()
  // À 40 cm de l'axe du mur en biais, à l'intérieur du triangle.
  await clickPlan(page, 4000, 3500)
  await expect(page.locator('#item-rotation')).toHaveValue('36,9')
  await expect(page.getByTestId('item-conflict')).toHaveCount(0)
  await page.getByTestId('layout-split').click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape5-biais.png' })
})
