import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function screenOf(page: Page, x: number, y: number) {
  const svg = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await svg.boundingBox())!
  const t = await svg.locator('> g').first().getAttribute('transform')
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t!)!
  return { x: box.x + Number(m[1]) + x * Number(m[3]), y: box.y + Number(m[2]) + y * Number(m[3]) }
}
async function clickPlan(page: Page, x: number, y: number) {
  const at = await screenOf(page, x, y)
  await page.mouse.click(at.x, at.y)
}

test('revêtements : sol et murs par pièce, faces d’un mur, travaux au m² dans le Projet', async ({ page }) => {
  const id = `revetements-${Date.now().toString(36)}`
  const p = JSON.parse(readFileSync('fixtures/appartement-test.json', 'utf8'))
  mkdirSync('test-results/e2e-data/projects', { recursive: true })
  writeFileSync(`test-results/e2e-data/projects/${id}.json`, JSON.stringify({ ...p, id, name: 'Revêtements' }))
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Revêtements')

  // Existant : le Séjour a un parquet, déjà en place (ni travaux ni prix).
  await page.getByRole('button', { name: 'Existant', exact: true }).click()
  await clickPlan(page, 2500, 2000)
  await page.locator('#room-floor-kind').selectOption({ label: 'Parquet' })
  await expect(page.getByLabel('À poser (travaux)')).toHaveCount(0)
  await expect(page.getByTestId('room-floor-area')).toHaveText('Surface : 29,10 m²')
  // Le plan 2D prend la teinte du sol.
  await expect(page.getByTestId('room-floor-fill')).toHaveAttribute('data-color', '#c49a6c')

  // Projet : le Séjour reprend le parquet de l'Existant (aussi sur le plan), puis passe au carrelage à 45,99 €/m².
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await expect(page.getByTestId('room-floor-fill')).toHaveAttribute('data-color', '#c49a6c')
  await clickPlan(page, 2500, 2000)
  await expect(page.locator('#room-floor-kind option:checked')).toHaveText('Comme l’existant (parquet)')
  await page.locator('#room-floor-kind').selectOption({ label: 'Carrelage' })
  await expect(page.getByTestId('room-floor').getByLabel('À poser (travaux)')).toBeChecked()
  await expect(page.getByTestId('room-floor-fill')).toHaveAttribute('data-color', '#d8d4cc')
  await page.locator('#room-floor-price').fill('45,99')
  await page.locator('#room-floor-price').press('Enter')
  // 29,10 m² × 45,99 € = 1 338,309 € → 1 338,31 €
  await expect(page.getByTestId('room-floor-area')).toContainText('1 338,31 €')

  // Murs de la pièce : peinture à 12,50 €/m², sans prix d'abord (total provisoire).
  await expect(page.getByTestId('room-walls')).toContainText('Murs de la pièce (5 faces)')
  await page.locator('#room-walls-kind').selectOption({ label: 'Peinture' })
  await expect(page.getByTestId('room-walls-area')).toHaveText('Surface : 46,98 m² · prix à renseigner')
  await page.locator('#room-walls-price').fill('12,50')
  await page.locator('#room-walls-price').press('Enter')
  // 46,9816 m² × 12,50 € = 587,27 €
  await page.getByRole('button', { name: 'Budget', exact: true }).click()
  const budget = page.getByTestId('budget-finishes')
  await expect(budget.locator('li', { hasText: 'Murs Séjour : peinture' })).toContainText('46,98 m²')
  await expect(budget.locator('li', { hasText: 'Murs Séjour' })).toContainText('587,27 €')
  await expect(budget.locator('li', { hasText: 'Sol Séjour' })).toContainText('1 338,31 €')

  // Un mur entre deux pièces : chaque face a son revêtement, nommée d'après sa pièce.
  await page.getByRole('button', { name: 'Propriétés', exact: true }).click()
  await clickPlan(page, 5000, 1500)
  await expect(page.getByTestId('wall-left')).toContainText('Côté Séjour')
  await expect(page.getByTestId('wall-right')).toContainText('Côté Chambre')
  await expect(page.locator('#wall-left-kind option:checked')).toHaveText('Peinture')
  await page.locator('#wall-right-kind').selectOption({ label: 'Lambris' })
  await page.getByTestId('wall-right').getByLabel('À poser (travaux)').uncheck()
  await expect(page.locator('#wall-right-price')).toHaveCount(0)

  // Annuler revient en arrière, une étape à la fois : le lambris redevient des travaux à chiffrer.
  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect(page.locator('#wall-right-price')).toHaveCount(1)
  await page.getByRole('button', { name: 'Budget', exact: true }).click()
  await expect(budget).toContainText('Murs Chambre : lambris')
  await page.getByRole('button', { name: 'Rétablir' }).click()
  await expect(budget).not.toContainText('Chambre')

  // 3D : capture pour vérifier à l'œil (sol carrelé, murs peints, lambris côté Chambre).
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await page.waitForTimeout(1000)
  await page.screenshot({ path: 'test-results/etape17-3d.png' })

  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  const saved = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  expect(saved.schemaVersion).toBe(6)
  const sejour = saved.roomLabels.filter((l: { name: string }) => l.name === 'Séjour')
  expect(sejour.map((l: { view: string; floor: { kind: string; status: string; unitPrice: number | null } }) => [l.view, l.floor.kind, l.floor.status, l.floor.unitPrice])).toEqual([
    ['existing', 'parquet', 'existing', null],
    ['project', 'tile', 'new', 4599],
  ])
  const w8 = saved.walls.find((w: { id: string }) => w.id === 'w8')
  expect(w8.finishes.project.right).toEqual({ kind: 'wood', color: '#c8a27a', status: 'existing', unitPrice: null })
  expect(w8.finishes.existing).toEqual({ left: null, right: null })
})
