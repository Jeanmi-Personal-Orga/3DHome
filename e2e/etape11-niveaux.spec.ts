import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function screenOf(page: Page, x: number, y: number) {
  const svg = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await svg.boundingBox())!
  const t = await svg.locator('> g').first().getAttribute('transform')
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t!)!
  return { x: box.x + Number(m[1]) + x * Number(m[3]), y: box.y + Number(m[2]) + y * Number(m[3]) }
}
const clickPlan = async (page: Page, x: number, y: number) => {
  const p = await screenOf(page, x, y)
  await page.mouse.click(p.x, p.y)
}
const money = (s: string | null) => (s ?? '').replace(/[\u202f\u00a0]/g, ' ')

test('plusieurs niveaux : un projet version 2 s’ouvre, on ajoute un étage, on le trace, on le chiffre', async ({ page }) => {
  const id = `niveaux-${Date.now().toString(36)}`
  const v2 = JSON.parse(readFileSync('fixtures/appartement-test-v2.json', 'utf8'))
  mkdirSync('test-results/e2e-data/projects', { recursive: true })
  writeFileSync(`test-results/e2e-data/projects/${id}.json`, JSON.stringify({ ...v2, id, name: 'Maison' }))
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Maison')

  // Le plan existant est devenu le niveau principal.
  const select = page.getByTestId('level-select')
  await expect(select.locator('option')).toHaveText(['Niveau principal'])
  await expect(page.locator('[data-wall-id]')).toHaveCount(10)
  await expect(page.getByTestId('level-below-toggle')).toHaveCount(0)

  // Ajouter un étage : vide, sol à 2,70 m, le niveau du dessous en transparence.
  await page.getByTestId('fold-levels').click()
  await page.getByTestId('level-add').click()
  await expect(select).toHaveValue('niv1')
  await expect(select.locator('option')).toHaveText(['Étage 1', 'Niveau principal'])
  await expect(page.locator('[data-wall-id]')).toHaveCount(0)
  await expect(page.locator('#level-elevation')).toHaveValue('2,7')
  await expect(page.getByTestId('level-below').locator('path')).not.toHaveCount(0)
  await page.getByTestId('level-below-toggle').click()
  await expect(page.getByTestId('level-below')).toHaveCount(0)
  await page.getByTestId('level-below-toggle').click()
  await page.getByTestId('level-name').fill('Étage')
  await page.getByTestId('level-name').press('Enter')
  await expect(select.locator('option')).toHaveText(['Étage', 'Niveau principal'])

  // Reprendre les murs du dessous, puis poser une prise à créer, à 100 €.
  await page.getByTestId('level-copy-walls').click()
  await expect(page.locator('[data-wall-id]')).toHaveCount(10)
  await expect(page.getByTestId('level-copy-walls')).toHaveCount(0)
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await page.keyboard.press('e')
  await clickPlan(page, 1500, 350)
  await expect(page.getByTestId('fitting-e1')).toHaveAttribute('data-status', 'new')
  await page.getByTestId('fitting-price').fill('100')
  await page.getByTestId('fitting-price').press('Enter')

  // Budget : le niveau affiché, chaque niveau, le logement entier (1 329 € + 100 €, provisoire).
  await page.getByTestId('tab-budget').click()
  await expect(page.locator('#budget-title')).toHaveText('Budget · Étage')
  expect(money(await page.getByTestId('budget-total').textContent())).toBe('100,00 €')
  expect(money(await page.getByTestId('budget-level-main').textContent())).toBe('1 329,00 €')
  expect(money(await page.getByTestId('budget-level-niv1').textContent())).toBe('100,00 €')
  expect(money(await page.getByTestId('budget-home-total').textContent())).toBe('1 429,00 €')
  await expect(page.getByTestId('status-total')).toContainText('1 429,00')
  await page.screenshot({ path: 'test-results/etape11-etage.png' })

  // Changer de niveau ne perd rien ; Annuler revient sur le niveau du changement annulé.
  await page.keyboard.press('PageDown')
  await expect(select).toHaveValue('main')
  await expect(page.getByTestId('fitting-e1')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(select).toHaveValue('niv1')
  expect(money(await page.getByTestId('budget-home-total').textContent())).toBe('1 329,00 €')
  await page.keyboard.press('Control+Shift+z')
  expect(money(await page.getByTestId('budget-home-total').textContent())).toBe('1 429,00 €')

  // 3D : depuis l'étage, le niveau principal est dessous ; depuis le niveau principal, l'étage est masqué sauf demande.
  await page.getByRole('button', { name: '2D+3D' }).click()
  await page.keyboard.press('PageUp')
  await expect(select).toHaveValue('niv1')
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape11-3d-etage.png' })
  await page.keyboard.press('PageDown')
  await expect(select).toHaveValue('main')
  await expect(page.getByTestId('show-upper-levels')).not.toBeChecked()
  await page.getByTestId('show-upper-levels').check()
  await page.waitForTimeout(500)
  await page.screenshot({ path: 'test-results/etape11-3d-tout.png' })
  await page.getByTestId('show-upper-levels').uncheck()

  // Enregistré au format 3 : le niveau principal à la racine, l'étage dans `levels`.
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  const saved = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  expect(saved.schemaVersion).toBe(4)
  expect(saved.mainLevel).toEqual({ name: 'Niveau principal', elevation: 0 })
  expect(saved.walls).toHaveLength(10)
  expect(saved.fittings).toEqual([])
  expect(saved.levels).toHaveLength(1)
  expect(saved.levels[0].name).toBe('Étage')
  expect(saved.levels[0].elevation).toBe(2700)
  expect(saved.levels[0].walls).toHaveLength(10)
  expect(saved.levels[0].fittings.map((f: { kind: string; price: number }) => [f.kind, f.price])).toEqual([['socket', 10000]])

  // Impression : un plan par niveau, puis le budget de chaque niveau et le total du logement.
  await page.reload()
  await expect(page.getByTestId('project-name')).toHaveText('Maison')
  await expect(select).toHaveValue('main')
  await page.getByTestId('print-open').click()
  const preview = page.getByTestId('print-preview')
  await expect(preview.getByTestId('print-page')).toHaveCount(3)
  expect(money(await preview.getByTestId('print-total').textContent())).toBe('1 429,00 €')
  await page.screenshot({ path: 'test-results/etape11-impression.png', fullPage: true })
  await preview.getByTestId('print-page').nth(2).screenshot({ path: 'test-results/etape11-impression-budget.png' })
  await preview.getByRole('button', { name: 'Fermer' }).click()

  // Supprimer l'étage (confirmation), puis annuler.
  await page.keyboard.press('PageUp')
  await expect(select).toHaveValue('niv1')
  page.once('dialog', (d) => void d.accept())
  // La section reste ouverte d'une visite à l'autre (préférence du navigateur).
  await expect(page.getByTestId('fold-levels')).toHaveAttribute('aria-expanded', 'true')
  await page.getByTestId('level-remove').click()
  await expect(select.locator('option')).toHaveText(['Niveau principal'])
  await expect(page.getByTestId('level-remove')).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(select.locator('option')).toHaveText(['Étage', 'Niveau principal'])
})
