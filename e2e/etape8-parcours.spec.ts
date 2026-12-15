import { expect, test, type Page } from '@playwright/test'

/** Les montants s'affichent avec une espace fine insécable : on la remplace pour comparer. */
const money = (s: string | null) => (s ?? '').replace(/[\u202f\u00a0]/g, ' ')

async function screenOf(page: Page, x: number, y: number) {
  const svg = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await svg.boundingBox())!
  const t = await svg.locator('> g').first().getAttribute('transform')
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t!)!
  return { x: box.x + Number(m[1]) + x * Number(m[3]), y: box.y + Number(m[2]) + y * Number(m[3]) }
}

async function totals(page: Page) {
  await page.getByTestId('tab-budget').click()
  return {
    furniture: money(await page.getByTestId('budget-furniture').textContent()),
    works: money(await page.getByTestId('budget-works').textContent()),
    total: money(await page.getByTestId('budget-total').textContent()),
  }
}

test('parcours complet : ouvrir, casser, meubler, vérifier le total', async ({ page }) => {
  // L'appartement de test : mobilier 499 + 350 € (+ un îlot sans prix, + une table déjà possédée), peinture 480 €.
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `parcours-${Date.now().toString(36)}`
  expect((await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id, name: 'Parcours complet' } })).ok()).toBe(true)

  // 1. Ouvrir, depuis l'accueil.
  await page.reload()
  await page.getByTestId('project-card').filter({ hasText: 'Parcours complet' }).getByRole('button', { name: 'Ouvrir' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Parcours complet')
  expect(await totals(page)).toEqual({ furniture: '849,00 €', works: '480,00 €', total: '1 329,00 €' })

  // 2. Casser la cloison non porteuse w8 : une ligne de démolition au prix par défaut, 100 €.
  await page.getByRole('button', { name: 'Propriétés' }).click()
  await page.keyboard.press('k')
  await page.getByTestId('wall-w8').click()
  await expect(page.getByTestId('demolish-dialog')).not.toBeVisible()
  await expect(page.getByTestId('wall-w8')).toHaveAttribute('data-status', 'demolished')
  await expect(page.getByTestId('room')).toHaveCount(2)
  expect(await totals(page)).toEqual({ furniture: '849,00 €', works: '580,00 €', total: '1 429,00 €' })

  // 3. Meubler : un canapé du catalogue (sans prix : rien n'est inventé), puis son prix, 300 €.
  await page.getByRole('button', { name: 'Propriétés' }).click()
  await page.keyboard.press('v')
  const head = page.getByTestId('fold-catalog-living')
  if ((await head.getAttribute('aria-expanded')) !== 'true') await head.click()
  await page.getByTestId('catalog-sofa').click()
  const at = await screenOf(page, 3000, 1800)
  await page.mouse.move(at.x, at.y)
  await page.mouse.click(at.x, at.y)
  await expect(page.locator('[data-item-id]')).toHaveCount(5)
  await expect(page.locator('[data-conflict="true"]')).toHaveCount(0)
  await expect(page.getByTestId('item-price')).toHaveValue('')
  await expect.poll(async () => money(await page.getByTestId('status-total').textContent())).toContain('Total provisoire 1 429,00 € · 2 prix à renseigner')
  await page.getByTestId('item-price').fill('300')
  await page.getByTestId('item-price').press('Enter')

  // Le prix manquant de l'îlot : 150 €.
  await page.getByTestId('item-i3').click({ force: true })
  await expect(page.locator('#item-name')).toHaveValue('Îlot fictif sans prix')
  await page.getByTestId('item-price').fill('150')
  await page.getByTestId('item-price').press('Enter')

  // 4. Vérifier le total : mobilier 499 + 350 + 150 + 300 = 1 299 € (la table possédée n'est pas comptée) ;
  //    travaux 480 + 100 = 580 € ; total 1 879 €, complet.
  expect(await totals(page)).toEqual({ furniture: '1 299,00 €', works: '580,00 €', total: '1 879,00 €' })
  await expect(page.getByTestId('budget-missing')).toHaveCount(0)
  await expect.poll(async () => money(await page.getByTestId('status-total').textContent())).toBe('Total 1 879,00 €')
  await page.screenshot({ path: 'test-results/etape8-parcours.png' })

  // Enregistré : le même total après rechargement.
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  await page.reload()
  await expect(page.getByTestId('project-name')).toHaveText('Parcours complet')
  expect(await totals(page)).toEqual({ furniture: '1 299,00 €', works: '580,00 €', total: '1 879,00 €' })
})
