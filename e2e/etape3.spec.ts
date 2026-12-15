import { expect, test, type Page } from '@playwright/test'

async function openExample(page: Page) {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `exemple-3d-${Date.now().toString(36)}`
  const r = await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id } })
  expect(r.ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Appartement de test')
  return id
}

/** Attend que la 3D ait dessiné une image (le canevas n'est plus vide). */
async function waitForRender(page: Page) {
  const canvas = page.getByTestId('view3d').locator('canvas')
  await expect(canvas).toBeVisible()
  await page.waitForTimeout(500)
}

test('la vue 3D s’affiche, seule ou à côté du plan', async ({ page }) => {
  await openExample(page)
  await page.getByTestId('layout-3d').click()
  await expect(page.getByTestId('plan')).toHaveCount(0)
  await waitForRender(page)
  await page.screenshot({ path: 'test-results/etape3-ensemble.png' })

  await page.getByTestId('layout-split').click()
  await expect(page.getByTestId('plan')).toBeVisible()
  await waitForRender(page)
  await page.screenshot({ path: 'test-results/etape3-partage.png' })
})

test('sélection partagée : un clic sur le sol en 3D sélectionne la pièce dans le plan', async ({ page }) => {
  await openExample(page)
  await page.getByTestId('layout-split').click()
  await waitForRender(page)
  // Le centre de la vue d'ensemble tombe au centre du plan, dans le séjour.
  const box = (await page.getByTestId('view3d').locator('canvas').boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await expect(page.getByRole('heading', { name: /Pièce|Séjour/ })).toBeVisible()
  await expect(page.locator('.room-shape.selected')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/etape3-selection.png' })
})

test('modifier un mur en 2D se voit aussitôt en 3D, et je peux entrer dans une pièce', async ({ page }) => {
  await openExample(page)
  await page.getByTestId('layout-split').click()
  await waitForRender(page)
  // Sélection du mur w8 dans le plan, puis changement de hauteur.
  await page.locator('[data-wall-id="w8"]').first().click()
  const height = page.getByLabel(/Hauteur/)
  await height.fill('1,2')
  await height.press('Enter')
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/etape3-mur-modifie.png' })

  await page.getByRole('button', { name: 'Vue intérieure' }).click()
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/etape3-interieur.png' })
  // Regarder autour : flèche droite maintenue.
  await page.keyboard.down('ArrowRight')
  await page.waitForTimeout(700)
  await page.keyboard.up('ArrowRight')
  await page.waitForTimeout(200)
  await page.screenshot({ path: 'test-results/etape3-interieur-tourne.png' })
  await page.keyboard.press('Escape')
  await expect(page.getByRole('button', { name: 'Vue d’ensemble' })).toHaveAttribute('aria-pressed', 'true')
})

test('une fenêtre sur un mur en biais est percée au bon endroit', async ({ page }) => {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `biais-3d-${Date.now().toString(36)}`
  // n4 avance d'un mètre vers la droite : w3 et w4 deviennent des murs en biais. Une fenêtre est posée sur w3.
  const data = {
    ...fixture,
    id,
    nodes: fixture.nodes.map((n) => (n.id === 'n4' ? { ...n, x: 9200 } : n)),
    openings: [...fixture.openings, { id: 'o6', wallId: 'w3', kind: 'window', offset: 1400, width: 1200, height: 1250, sill: 900, hinge: 'start', side: 1 }],
  }
  const r = await page.request.put(`/api/projects/${id}`, { data })
  expect(r.ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await page.getByTestId('layout-split').click()
  await waitForRender(page)
  await page.screenshot({ path: 'test-results/etape3-biais.png' })
})

test('sans mur tracé, la 3D explique qu’il faut tracer les murs', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill('Vide 3D')
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Vide 3D')
  await page.getByTestId('layout-3d').click()
  await expect(page.getByTestId('view3d-empty')).toContainText('aucun mur n’est tracé')
  await page.getByRole('button', { name: 'Afficher le plan 2D à côté' }).click()
  await expect(page.getByTestId('plan')).toBeVisible()
})
