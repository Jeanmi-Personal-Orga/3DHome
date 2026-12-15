import { expect, test, type Page } from '@playwright/test'

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill(name)
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText(name)
}

const money = (s: string | null) => (s ?? '').replace(/[\u202f\u00a0]/g, ' ')
const planCenter = async (page: Page, dx = 0) => {
  const b = (await page.getByRole('application', { name: 'Plan 2D' }).boundingBox())!
  return { x: b.x + b.width / 2 + dx, y: b.y + b.height / 2 }
}
const libraryEntries = (page: Page, name: string) => page.locator('.library-item > .catalog-item').filter({ hasText: name })

test('catalogue étendu : tailles courantes par pièce, sans prix', async ({ page }) => {
  await newProject(page, 'Catalogue étendu')
  await page.getByTestId('fold-catalog-kitchen').click()
  for (const key of ['base-cabinet-30', 'base-cabinet-40', 'base-cabinet', 'base-cabinet-80', 'corner-cabinet', 'oven-column', 'hood', 'worktop'])
    await expect(page.getByTestId(`catalog-${key}`)).toBeVisible()
  await page.getByTestId('fold-catalog-entry').click()
  await expect(page.getByTestId('catalog-shoe-cabinet')).toContainText('Meuble à chaussures')
  await expect(page.getByTestId('shops-entry')).toBeVisible()

  // Une variante se pose avec ses propres dimensions, sans prix.
  await page.locator('#catalog-search').fill('lit 140')
  await page.getByTestId('catalog-bed-140').click()
  const c = await planCenter(page)
  await page.mouse.click(c.x, c.y)
  await expect(page.locator('#item-width')).toHaveValue('1,4')
  await expect(page.getByTestId('item-price')).toHaveValue('')
})

test('bibliothèque : un produit gardé dans un projet se pose dans un autre, qui garde sa copie', async ({ page }) => {
  const name = 'Lit chêne 140 (bibliothèque)'
  await newProject(page, 'Projet A')
  await page.locator('#catalog-search').fill('lit 140')
  await page.getByTestId('catalog-bed-140').click()
  let c = await planCenter(page)
  await page.mouse.click(c.x, c.y)
  await page.locator('#item-name').fill(name)
  await page.locator('#item-name').press('Enter')
  await page.getByTestId('item-price').fill('349,90')
  await page.getByTestId('item-price').press('Enter')
  await page.getByTestId('item-keep').click()
  await expect(page.getByTestId('item-in-library')).toBeVisible()
  await expect(page.getByRole('status').filter({ hasText: 'gardé dans ta bibliothèque' })).toBeVisible()

  // Projet B : le produit est dans « Ma bibliothèque », avec son prix.
  await newProject(page, 'Projet B')
  await page.getByTestId('fold-catalog-library').click()
  const entry = libraryEntries(page, name)
  await expect(entry).toHaveCount(1)
  await expect.poll(async () => money(await entry.textContent())).toContain('349,90 €')
  await page.getByTestId('fold-catalog-library').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/etape7-bibliotheque.png' })
  await entry.click()
  c = await planCenter(page, 100)
  await page.mouse.click(c.x, c.y)
  await expect(page.locator('[data-item-id]')).toHaveCount(1)
  await expect(page.locator('#item-name')).toHaveValue(name)
  await expect(page.getByTestId('item-price')).toHaveValue('349,90')
  await expect(page.getByTestId('item-in-library')).toBeVisible()

  // Un seul Ctrl+Z retire l'objet et sa fiche copiée.
  await page.keyboard.press('Escape')
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-item-id]')).toHaveCount(0)
  await expect(page.locator('[data-testid^="catalog-product-"]')).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(page.locator('[data-item-id]')).toHaveCount(1)

  // Retirer de la bibliothèque : le projet garde sa copie ; après rechargement, la bibliothèque ne l'a plus.
  const id = (await entry.getAttribute('data-testid'))!.replace('library-', '')
  await page.getByTestId(`library-remove-${id}`).click()
  await expect(libraryEntries(page, name)).toHaveCount(0)
  await expect(page.locator('[data-item-id]')).toHaveCount(1)
  await page.getByTestId('fold-catalog-mine').click()
  await expect(page.locator('[data-testid^="catalog-product-"]').filter({ hasText: name })).toHaveCount(1)
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  await page.reload()
  // Les meubles ne s'affichent qu'en vue Projet ; l'application se rouvre en vue Existant.
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await expect(page.locator('[data-item-id]')).toHaveCount(1)
  await page.locator('#catalog-search').fill('chêne')
  await expect(libraryEntries(page, name)).toHaveCount(0)
})
