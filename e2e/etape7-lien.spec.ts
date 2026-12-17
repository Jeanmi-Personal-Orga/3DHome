import { expect, test, type Page } from '@playwright/test'

// Le serveur de test lit les pages fictives de fixtures/pages (PRODUCT_PAGES_DIR) : aucun vrai site n'est contacté.

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill(name)
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText(name)
  return decodeURIComponent(page.url().split('/projet/')[1]!)
}

const mine = (page: Page) => page.locator('[data-testid^="catalog-product-"]')

async function readLink(page: Page, url: string) {
  await page.getByTestId('link-open').click()
  await page.getByTestId('link-url').fill(url)
  await page.getByTestId('link-read').click()
  await expect(page.getByTestId('link-form')).toBeVisible()
}

test('lien d’une page complète : formulaire prérempli, rien n’est ajouté sans validation, puis pose', async ({ page }) => {
  await newProject(page, 'Import par lien')
  const outside: string[] = []
  page.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:5173/')) outside.push(r.url())
  })

  await readLink(page, 'https://www.ikea.com/fr/fr/p/complete/')
  await expect(page.locator('#link-name')).toHaveValue('Canapé Fictif 3 places, gris')
  await expect(page.locator('#link-width')).toHaveValue('210')
  await expect(page.locator('#link-depth')).toHaveValue('95')
  await expect(page.locator('#link-height')).toHaveValue('85')
  await expect(page.locator('#link-price')).toHaveValue('599')
  await expect(page.locator('#link-brand')).toHaveValue('Marque Fictive')
  await expect(page.locator('#link-url')).toHaveValue('https://www.ikea.com/fr/fr/p/complete/')
  await expect(page.getByTestId('link-form')).toContainText('Lu dans : données produit de la page')
  await page.screenshot({ path: 'test-results/etape7-lien-formulaire.png' })

  // Annuler : rien n'est ajouté.
  await page.getByTestId('link-dialog').getByRole('button', { name: 'Annuler' }).click()
  await expect(mine(page)).toHaveCount(0)

  // Valider après correction : ajouté, puis posé d'un clic.
  await readLink(page, 'https://www.ikea.com/fr/fr/p/complete/')
  await page.locator('#link-type').selectOption({ label: 'Canapé' })
  await page.locator('#link-name').fill('Canapé du salon')
  await expect(page.getByTestId('link-photo')).toBeChecked()
  await page.getByTestId('link-add').click()
  await expect(page.getByTestId('link-dialog')).toBeHidden()
  await expect(mine(page)).toHaveCount(1)
  const plan = (await page.getByRole('application', { name: 'Plan 2D' }).boundingBox())!
  await page.mouse.click(plan.x + plan.width / 2, plan.y + plan.height / 2)
  await expect(page.locator('[data-item-id]')).toHaveCount(1)
  await expect(page.locator('#item-name')).toHaveValue('Canapé du salon')
  await expect(page.getByTestId('item-price')).toHaveValue('599')
  await expect(page.getByTestId('item-in-library')).toBeVisible()
  // La photo a été téléchargée par le serveur local après validation, et s'affiche depuis lui.
  const photo = page.getByTestId('item-photo')
  await expect(photo).toHaveAttribute('src', /^\/api\/images\//)
  await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(120)
  await page.screenshot({ path: 'test-results/etape7-lien-photo.png' })

  // Seul le serveur local a été appelé.
  expect(outside).toEqual([])
})

test('page sans prix : prix vide ; dimensions dans un ordre incertain : à vérifier, inversion possible', async ({ page }) => {
  await newProject(page, 'Lien sans prix')
  await readLink(page, 'https://www.ikea.com/fr/fr/p/sans-prix/')
  await expect(page.locator('#link-price')).toHaveValue('')
  await page.getByTestId('link-dialog').getByRole('button', { name: 'Annuler' }).click()

  await readLink(page, 'https://www.ikea.com/fr/fr/p/table-membre/')
  await expect(page.locator('#link-price')).toHaveValue('499') // prix public, pas le prix membre (399)
  await expect(page.getByTestId('link-ambiguous')).toBeVisible()
  await page.getByTestId('link-swap').click()
  await expect(page.locator('#link-width')).toHaveValue('235')
  await expect(page.locator('#link-depth')).toHaveValue('100')
  await page.getByTestId('link-dialog').getByRole('button', { name: 'Annuler' }).click()

  await readLink(page, 'https://www.ikea.com/fr/fr/p/prix-virgule/')
  await expect(page.locator('#link-price')).toHaveValue('1249,90')
  await expect(page.locator('#link-depth')).toHaveValue('48,5')
})

test('refus du site, site absent de la liste, adresse locale : formulaire manuel avec le lien conservé', async ({ page }) => {
  await newProject(page, 'Lien refusé')
  for (const [url, message] of [
    ['https://www.ikea.com/fr/fr/p/refus/', 'Ce site ne permet pas la lecture automatique. Ouvre la page du produit dans ton navigateur et clique sur le favori « → Mon Plan 3D », ou saisis le produit toi-même.'],
    ['https://www.ikea.com/fr/fr/p/captcha/', 'Ce site ne permet pas la lecture automatique.'],
    ['https://www.exemple.org/canape', '« www.exemple.org » n’est pas dans la liste des sites lus.'],
    ['https://127.0.0.1/admin', 'Une adresse IP n’est pas lue'],
    ['https://www.ikea.com/redirige-local', 'Le site renvoie ailleurs'],
  ] as const) {
    await readLink(page, url)
    await expect(page.getByTestId('link-notice')).toContainText(message)
    await expect(page.locator('#link-url')).toHaveValue(url)
    await expect(page.locator('#link-name')).toHaveValue('')
    await page.getByTestId('link-dialog').getByRole('button', { name: 'Annuler' }).click()
  }
  await expect(mine(page)).toHaveCount(0)
})

test('saisie à la main : aucune requête, champs vérifiés, prix inconnu accepté', async ({ page }) => {
  await newProject(page, 'Saisie manuelle')
  const previews: string[] = []
  page.on('request', (r) => {
    if (r.url().includes('/api/products/preview')) previews.push(r.url())
  })
  await page.getByTestId('link-open').click()
  await page.getByTestId('link-manual').click()
  await expect(page.getByTestId('link-photo')).toHaveCount(0)
  await page.getByTestId('link-add').click()
  await expect(page.getByTestId('link-form')).toContainText('Nom obligatoire.')
  await page.locator('#link-name').fill('Étagère murale')
  await page.locator('#link-width').fill('80')
  await page.locator('#link-depth').fill('25')
  await page.locator('#link-height').fill('3')
  await page.getByTestId('link-keep').uncheck()
  await page.getByTestId('link-add').click()
  await expect(mine(page)).toHaveCount(1)
  expect(previews).toEqual([])
})

test('un prix de plus de 30 jours est signalé, et s’actualise pour ce seul produit', async ({ page }) => {
  const id = await newProject(page, 'Prix ancien')
  const p = await (await page.request.get(`/api/projects/${id}`)).json()
  p.products = [
    { id: 'p1', name: 'Canapé ancien prix', category: 'sofa', width: 2100, depth: 950, height: 850, price: 55000, priceDate: '2026-01-10', url: 'https://www.ikea.com/fr/fr/p/complete/', imageId: null, brand: null, color: '#7a8a99', modelId: null },
  ]
  p.items = [{ id: 'i1', productId: 'p1', x: 0, y: 0, elevation: 0, rotation: 0, owned: false }]
  expect((await page.request.put(`/api/projects/${id}`, { data: p })).ok()).toBe(true)
  await page.reload()

  await page.getByRole('button', { name: 'Budget' }).click()
  await expect(page.getByTestId('budget-stale')).toContainText('à vérifier')
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await page.locator('[data-item-id="i1"]').click()
  await page.getByRole('button', { name: 'Propriétés' }).click()
  await expect(page.getByTestId('item-price-stale')).toContainText('noté le 10/01/2026')
  await page.getByTestId('item-price-refresh').click()
  await expect(page.getByRole('status').filter({ hasText: 'Prix mis à jour' })).toBeVisible()
  await expect(page.getByTestId('item-price')).toHaveValue('599')
  await expect(page.getByTestId('item-price-stale')).toHaveCount(0)
})
