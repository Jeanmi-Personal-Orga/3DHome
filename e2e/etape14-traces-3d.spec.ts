import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function screenOf(page: Page, x: number, y: number) {
  const svg = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await svg.boundingBox())!
  const t = await svg.locator('> g').first().getAttribute('transform')
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t!)!
  return { x: box.x + Number(m[1]) + x * Number(m[3]), y: box.y + Number(m[2]) + y * Number(m[3]) }
}

test('tracés en 3D : tubes à leur hauteur, case pour les masquer, verticales comptées', async ({ page }) => {
  const id = `traces3d-${Date.now().toString(36)}`
  const p = JSON.parse(readFileSync('fixtures/appartement-test.json', 'utf8'))
  // Interrupteur sur la face du mur du haut, point lumineux au plafond, arrivée d'eau dans la salle de bain.
  p.fittings = [
    { id: 'e1', kind: 'switch', x: 1000, y: 100, height: 1100, status: 'new', price: null },
    { id: 'e2', kind: 'light', x: 2500, y: 3000, height: 2500, status: 'new', price: null },
    { id: 'e3', kind: 'water-supply', x: 8000, y: 4400, height: 500, status: 'new', price: null },
  ]
  p.runs = [
    {
      id: 'c1',
      kind: 'electric',
      points: [
        { x: 1000, y: 100 },
        { x: 1000, y: 3000 },
        { x: 2500, y: 3000 },
      ],
      extra: 0,
      status: 'new',
      unitPrice: null,
    },
    {
      id: 'c2',
      kind: 'water-supply',
      points: [
        { x: 6000, y: 4400 },
        { x: 8000, y: 4400 },
      ],
      extra: 0,
      status: 'new',
      unitPrice: null,
    },
    {
      id: 'c3',
      kind: 'drain',
      points: [
        { x: 5300, y: 4150 },
        { x: 7500, y: 4150 },
      ],
      extra: 0,
      status: 'existing',
      unitPrice: null,
    },
  ]
  mkdirSync('test-results/e2e-data/projects', { recursive: true })
  writeFileSync(`test-results/e2e-data/projects/${id}.json`, JSON.stringify({ ...p, id, name: 'Tracés 3D' }))
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Tracés 3D')
  await page.getByRole('button', { name: 'Projet', exact: true }).click()

  // Verticales : 2 450 − 1 100 + 2 500 − 2 450 = 1 400 mm, reprises en une opération annulable.
  // Clic sur le trait vertical de la gaine (outil Sélection).
  const on = await screenOf(page, 1000, 1500)
  await page.mouse.click(on.x, on.y)
  await expect(page.getByTestId('run-count-drops')).toHaveText('Compter les verticales (1,40 m)')
  await page.getByTestId('run-count-drops').click()
  await expect(page.getByTestId('run-length')).toHaveText('5,80 m')
  await expect(page.getByTestId('run-count-drops')).toHaveCount(0)
  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect(page.getByTestId('run-length')).toHaveText('4,40 m')
  await page.getByTestId('run-count-drops').click()

  // 3D : la case est cochée par défaut ; la décocher est gardée au rechargement.
  await page.getByRole('button', { name: '3D', exact: true }).click()
  const toggle = page.getByTestId('show-runs')
  await expect(toggle).toBeChecked()
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape14-3d.png' })
  // Un clic sur le tuyau d'alimentation (vue d'ensemble, fenêtre 1440 × 900) le sélectionne.
  await page.mouse.click(863, 524)
  await expect(page.getByTestId('run-properties')).toContainText('Alimentation d’eau')
  await toggle.uncheck()
  await page.waitForTimeout(400)
  await page.screenshot({ path: 'test-results/etape14-3d-sans.png' })
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  await page.reload()
  await page.getByRole('button', { name: '3D', exact: true }).click()
  await expect(page.getByTestId('show-runs')).not.toBeChecked()
  await page.getByTestId('show-runs').check()

  const saved = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  expect(saved.runs[0].extra).toBe(1400)
})
