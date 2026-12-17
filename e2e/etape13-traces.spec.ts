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

test('tracés : un projet version 3 s’ouvre, on trace une gaine et des tuyaux, on chiffre au mètre', async ({ page }) => {
  const id = `traces-${Date.now().toString(36)}`
  const v3 = JSON.parse(readFileSync('fixtures/appartement-test-v3.json', 'utf8'))
  mkdirSync('test-results/e2e-data/projects', { recursive: true })
  writeFileSync(`test-results/e2e-data/projects/${id}.json`, JSON.stringify({ ...v3, id, name: 'Tracés' }))
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Tracés')
  await page.getByRole('button', { name: 'Projet', exact: true }).click()

  // Un point lumineux et un interrupteur, pour accrocher la gaine.
  await page.getByTestId('fold-fittings').click()
  await page.getByTestId('fitting-kind-light').click()
  await clickPlan(page, 2500, 3000)
  await page.getByTestId('fitting-kind-switch').click()
  await clickPlan(page, 1000, 350)

  // Gaine : de l'interrupteur (clic à côté : accroché), coude, jusqu'au point lumineux ; double-clic pour finir.
  await page.getByTestId('run-kind-electric').click()
  await clickPlan(page, 1040, 130)
  await clickPlan(page, 1010, 3000)
  const end = await screenOf(page, 2480, 3000)
  await page.mouse.dblclick(end.x, end.y)
  const c1 = page.getByTestId('run-c1')
  await expect(c1).toHaveAttribute('data-status', 'new')
  await expect(page.getByTestId('run-properties')).toContainText('Gaine électrique')
  // Interrupteur à y = 100 (face du mur) → coude (1000, 3000) par accroche à 90° → point lumineux (2500, 3000) : 2 900 + 1 500.
  await expect(page.getByTestId('run-length')).toHaveText('4,40 m')
  await expect(page.getByTestId('run-label-c1')).toHaveText(/G 4,40 m/)

  // Montées et descentes dans les murs : + 2,30 m, saisis à la main.
  await page.getByLabel('Montées et descentes').fill('2,30')
  await page.getByLabel('Montées et descentes').press('Enter')
  await expect(page.getByTestId('run-length')).toHaveText('6,70 m')
  await page.getByTestId('run-price').fill('12,5')
  await page.getByTestId('run-price').press('Enter')
  // 6,70 m × 12,50 € = 83,75 €.
  await expect(page.getByTestId('run-amount')).toHaveText(/83,75/)

  // Évacuation tracée avec Entrée ; Échap annule un tracé en cours.
  await page.getByTestId('run-kind-drain').click()
  await clickPlan(page, 6000, 4500)
  await clickPlan(page, 8000, 4500)
  await page.keyboard.press('Enter')
  await expect(page.getByTestId('run-c2')).toBeVisible()
  await page.getByTestId('run-kind-water-supply').click()
  await clickPlan(page, 6000, 4000)
  await clickPlan(page, 7000, 4000)
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('run-c3')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/etape13-plan.png' })

  // Budget : la gaine chiffrée, l'évacuation à renseigner : total provisoire.
  await page.getByTestId('tab-budget').click()
  const runs = page.getByTestId('budget-runs')
  await expect(runs).toContainText('Gaines électriques à créer')
  await expect(runs).toContainText('6,70 m')
  await expect(runs).toContainText('83,75')
  await expect(runs).toContainText('Tuyaux d’évacuation à créer')
  await expect(runs).toContainText('Prix à renseigner')
  await expect(page.locator('.total')).toContainText('Total provisoire')
  await page.screenshot({ path: 'test-results/etape13-budget.png' })

  // Un clic sur la ligne sélectionne le tracé ; on le chiffre : 20 €/m × 2 m = 40 €.
  await runs.getByRole('button', { name: 'Tuyaux d’évacuation à créer' }).click()
  await page.getByRole('button', { name: 'Propriétés' }).click()
  await expect(page.getByTestId('run-properties')).toContainText('Évacuation')
  await page.getByTestId('run-price').fill('20')
  await page.getByTestId('run-price').press('Enter')
  await expect(page.getByTestId('run-amount')).toHaveText(/40,00/)

  // Glisser un sommet : la longueur suit (évacuation allongée à 3 m).
  const from = await screenOf(page, 8000, 4500)
  const to = await screenOf(page, 9000, 4500)
  await page.getByTestId('run-price').blur()
  await page.keyboard.press('v')
  await page.mouse.move(from.x, from.y)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 5 })
  await page.mouse.up()
  await expect(page.getByTestId('run-length')).toHaveText('3,00 m')

  // Enregistré en version 4 avec les tracés.
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  const saved = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  expect(saved.schemaVersion).toBe(6)
  expect(saved.runs.map((r: { kind: string; status: string; extra: number; unitPrice: number }) => [r.kind, r.status, r.extra, r.unitPrice])).toEqual([
    ['electric', 'new', 2300, 1250],
    ['drain', 'new', 0, 2000],
  ])

  // Impression : tracés dessinés, légende, lignes au mètre.
  await page.getByTestId('print-open').click()
  const preview = page.getByTestId('print-preview')
  await expect(preview).toContainText('Gaines électriques à créer')
  await expect(preview).toContainText('12,50 € / m')
  await expect(preview).toContainText('G gaine électrique')
  await page.screenshot({ path: 'test-results/etape13-impression.png', fullPage: true })
  await preview.getByRole('button', { name: 'Fermer' }).click()

  // Supprimer corrige une erreur.
  await page.getByTestId('run-c2').locator('path').first().click({ force: true })
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('run-c2')).toHaveCount(0)
})
