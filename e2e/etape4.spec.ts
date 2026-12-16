import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function openExample(page: Page) {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `exemple-e4-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e4)}`
  const r = await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id } })
  expect(r.ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Appartement de test')
  return id
}

/** Les montants s'affichent avec une espace fine insécable : on la remplace pour comparer. */
const money = (s: string | null) => (s ?? '').replace(/[\u202f\u00a0]/g, ' ')

async function expectTotals(page: Page, works: string, total: string) {
  await page.getByTestId('tab-budget').click()
  await expect.poll(async () => money(await page.getByTestId('budget-works').textContent())).toBe(works)
  await expect.poll(async () => money(await page.getByTestId('budget-total').textContent())).toBe(total)
}

test('casser w8 donne le second tableau ; Ctrl+Z annule en une fois ; restaurer ramène le premier', async ({ page }) => {
  await openExample(page)
  await expectTotals(page, '480,00 €', '1 329,00 €')
  await expect(page.getByTestId('budget-missing')).toHaveText('Total provisoire : 1 prix à renseigner.')

  // w8 est non porteur : pas d'avertissement.
  await page.keyboard.press('k')
  await page.getByTestId('wall-w8').click()
  await expect(page.getByTestId('demolish-dialog')).not.toBeVisible()
  await expect(page.getByTestId('view-project')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByTestId('room')).toHaveCount(2)
  await expect(page.getByTestId('room-label').filter({ hasText: 'Séjour' })).toContainText('41,23 m²')
  await expect(page.getByTestId('room-label').filter({ hasText: 'Salle de bain' })).toContainText('6,25 m²')
  await expectTotals(page, '580,00 €', '1 429,00 €')
  await expect.poll(async () => money(await page.getByTestId('status-total').textContent())).toContain('Total provisoire 1 429,00 € · 1 prix à renseigner')
  await expect.poll(async () => money(await page.getByTestId('status-delta').textContent())).toBe('+100,00 €')
  await expect(page.getByTestId('wall-w8')).toHaveAttribute('data-status', 'demolished')
  await expect(page.getByTestId('wall-mark-w8')).toContainText('D')
  await page.screenshot({ path: 'test-results/etape4-w8-casse.png' })

  // Vue Existant : les trois pièces d'origine, en lecture seule.
  await page.getByTestId('view-existing').click()
  await expect(page.getByTestId('room')).toHaveCount(3)
  await expect(page.getByTestId('readonly-banner')).toBeVisible()
  await page.getByTestId('view-project').click()

  // Un seul Ctrl+Z annule la démolition et sa ligne de coût.
  await page.keyboard.press('Control+z')
  await expect(page.getByTestId('room')).toHaveCount(3)
  await expectTotals(page, '480,00 €', '1 329,00 €')
  await page.keyboard.press('Control+Shift+z')
  await expectTotals(page, '580,00 €', '1 429,00 €')

  // Restaurer depuis le panneau du mur.
  await page.keyboard.press('v')
  await page.getByTestId('wall-w8').click()
  await page.getByRole('button', { name: 'Propriétés' }).click()
  await expect(page.getByTestId('wall-status')).toContainText('Démoli')
  await page.getByRole('button', { name: 'Restaurer' }).click()
  await expect(page.getByTestId('room')).toHaveCount(3)
  await expect(page.getByTestId('room-label').filter({ hasText: 'Séjour' })).toContainText('29,10 m²')
  await expectTotals(page, '480,00 €', '1 329,00 €')
})

test('un mur inconnu ou porteur affiche l’avertissement complet ; un porteur crée une ligne sans prix', async ({ page }) => {
  await openExample(page)
  const spec = readFileSync('docs/SPEC.md', 'utf8')
  const warning = /> (Ce mur est peut-être porteur\..*)/.exec(spec)![1]!
  const norm = (s: string | null) => (s ?? '').replace(/[’']/g, "'").trim()

  // w9 : structure inconnue. Annuler ne casse rien.
  await page.keyboard.press('k')
  await page.getByTestId('wall-w9').click()
  const dialog = page.getByTestId('demolish-dialog')
  await expect(dialog).toBeVisible()
  expect(norm(await dialog.locator('#demolish-warning').textContent())).toBe(norm(warning))
  await page.screenshot({ path: 'test-results/etape4-avertissement.png' })
  await dialog.getByRole('button', { name: 'Annuler' }).click()
  await expect(dialog).not.toBeVisible()
  await expect(page.getByTestId('wall-w9')).toHaveAttribute('data-status', 'existing')

  // w1 : porteur. Après confirmation, la ligne n'a pas de prix et le total est provisoire.
  await page.getByTestId('wall-w1').click()
  await expect(dialog).toBeVisible()
  expect(norm(await dialog.locator('#demolish-warning').textContent())).toBe(norm(warning))
  await expect(dialog).toContainText('prix à renseigner')
  await dialog.getByRole('button', { name: 'J’ai compris, casser ce mur' }).click()
  await expect(page.getByTestId('wall-w1')).toHaveAttribute('data-status', 'demolished')
  await expectTotals(page, '480,00 €', '1 329,00 €')
  await expect(page.getByTestId('budget-missing')).toHaveText('Total provisoire : 2 prix à renseigner.')
  await expect(page.getByTestId('work-t2')).toContainText('Prix à renseigner')

  // Le prix se renseigne dans le budget.
  await page.getByLabel('Prix de Démolition du mur w1 (€)').fill('1 500')
  await page.getByLabel('Prix de Démolition du mur w1 (€)').press('Enter')
  await expectTotals(page, '1 980,00 €', '2 829,00 €')
  await page.screenshot({ path: 'test-results/etape4-budget.png' })
})

test('je casse seulement une moitié de mur après l’avoir coupé', async ({ page }) => {
  await openExample(page)
  await page.keyboard.press('c')
  await page.getByTestId('wall-w10').click() // coupe au milieu : x = 6600
  await page.keyboard.press('k')
  // w10 va de n8 à la coupe ; la seconde moitié est le nouveau mur w11.
  await page.getByTestId('wall-w11').click()
  await expect(page.getByTestId('demolish-dialog')).toBeVisible() // w10 est de structure inconnue
  await page.getByRole('button', { name: 'J’ai compris, casser ce mur' }).click()
  await expect(page.getByTestId('wall-w11')).toHaveAttribute('data-status', 'demolished')
  await expect(page.getByTestId('wall-w10')).toHaveAttribute('data-status', 'existing')
  await expectTotals(page, '580,00 €', '1 429,00 €')
  await expect(page.getByTestId('loose-end')).toHaveCount(0) // ouverture voulue : pas de signal « pièce non fermée »
  await page.screenshot({ path: 'test-results/etape4-moitie.png' })
  await page.getByTestId('layout-split').click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape4-moitie-3d.png' })
})

test('un mur tracé en vue Projet est un mur nouveau', async ({ page }) => {
  await openExample(page)
  await page.getByTestId('view-project').click()
  await page.keyboard.press('m')
  const plan = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await plan.boundingBox())!
  // Une cloison dans le séjour, en tapant sa longueur.
  await page.mouse.click(box.x + box.width * 0.3, box.y + box.height * 0.45)
  await page.keyboard.type('1,5')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-status="new"]')).toHaveCount(1)
  const newId = await page.locator('[data-status="new"]').getAttribute('data-wall-id')
  await expect(page.getByTestId(`wall-mark-${newId}`)).toContainText('N')
  // En vue Existant, il n'apparaît pas.
  await page.getByTestId('view-existing').click()
  await expect(page.locator('[data-status="new"]')).toHaveCount(0)
})

test('le CSV s’ouvre dans Excel avec accents et décimales corrects', async ({ page }) => {
  await openExample(page)
  await page.getByTestId('tab-budget').click()
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export-csv').click()])
  expect(download.suggestedFilename()).toMatch(/-budget\.csv$/)
  const bytes = readFileSync(await download.path())
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf]) // BOM UTF-8 : Excel lit les accents
  const text = bytes.toString('utf8').slice(1)
  const lines = text.split('\r\n')
  expect(lines[0]).toBe('Catégorie;Libellé;Quantité;Unité;Prix unitaire (€);Montant (€);Remarque')
  expect(lines).toContain('Mobilier et équipement;Îlot fictif sans prix;1;unité;;;Prix à renseigner')
  expect(lines).toContain('Travaux;Peinture (prix fictif);40;m²;12,00;480,00;')
  expect(lines).toContain('Total;Appartement de test;;;;1329,00;Total provisoire : 1 prix à renseigner')
})
