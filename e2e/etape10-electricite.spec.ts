import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'


async function screenOf(page: Page, x: number, y: number) {
  const svg = page.getByRole('application', { name: 'Plan 2D' })
  const box = (await svg.boundingBox())!
  const t = await svg.locator('> g').first().getAttribute('transform')
  const m = /translate\(([-\d.e]+) ([-\d.e]+)\) scale\(([-\d.e]+)\)/.exec(t!)!
  return {
    x: box.x + Number(m[1]) + x * Number(m[3]),
    y: box.y + Number(m[2]) + y * Number(m[3]),
  }
}
const clickPlan = async (page: Page, x: number, y: number) => {
  const p = await screenOf(page, x, y)
  await page.mouse.click(p.x, p.y)
}

test('électricité et eau : un projet version 1 s’ouvre, on pose, on dépose, on chiffre', async ({ page }) => {
  // Un fichier de la version 1, posé tel quel dans le dossier des projets.
  const id = `elec-${Date.now().toString(36)}`
  const v1 = JSON.parse(readFileSync('fixtures/appartement-test-v1.json', 'utf8'))
  mkdirSync('test-results/e2e-data/projects', { recursive: true })
  writeFileSync(`test-results/e2e-data/projects/${id}.json`, JSON.stringify({ ...v1, id, name: 'Ancien format' }))
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Ancien format')

  // Vue Existant : une prise existante près du mur du haut → accrochée à sa face (y = 100).
  await page.keyboard.press('e')
  await expect(page.getByTestId('fitting-ghost')).toHaveCount(0) // pas encore de curseur sur le plan
  await clickPlan(page, 1500, 350)
  const e1 = page.getByTestId('fitting-e1')
  await expect(e1).toHaveAttribute('data-status', 'existing')
  await expect(page.getByTestId('fitting-properties')).toContainText('Prise')
  await expect(page.getByTestId('fitting-price')).toHaveCount(0) // un point existant ne coûte rien

  // Vue Projet : un interrupteur à créer, choisi dans la section « Électricité et eau ».
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await page.getByTestId('fold-fittings').click()
  await page.getByTestId('fitting-kind-switch').click()
  await clickPlan(page, 2500, 350)
  await expect(page.getByTestId('fitting-e2')).toHaveAttribute('data-status', 'new')
  await expect(page.getByTestId('fitting-properties')).toContainText('Interrupteur')
  await expect(page.getByTestId('fitting-status')).toHaveText('À créer')
  // Une arrivée d'eau, et un point lumineux posé loin des murs.
  await page.getByTestId('fitting-kind-water-supply').click()
  await clickPlan(page, 7900, 3000)
  await page.getByTestId('fitting-kind-light').click()
  await clickPlan(page, 2500, 3000)

  // Budget : regroupé, prix à renseigner, total provisoire.
  await page.getByTestId('tab-budget').click()
  const lines = page.getByTestId('budget-fittings')
  await expect(lines).toContainText('Interrupteurs à créer')
  await expect(lines).toContainText('Arrivées d’eau à créer')
  await expect(lines).toContainText('Prix à renseigner')
  await expect(page.locator('.total')).toContainText('Total provisoire')

  // Déposer la prise existante : barrée, gardée, comptée dans les travaux.
  await page.getByRole('button', { name: 'Propriétés' }).click()
  await page.keyboard.press('v')
  await e1.click()
  await page.getByTestId('fitting-remove').click()
  await expect(e1).toHaveAttribute('data-status', 'removed')
  await page.getByTestId('fitting-price').fill('30')
  await page.getByTestId('fitting-price').press('Enter')

  // Prix des points à créer : 85 € l'interrupteur, 150 € l'arrivée d'eau, 60 € le point lumineux.
  for (const [fid, price] of [
    ['e2', '85'],
    ['e3', '150'],
    ['e4', '60'],
  ]) {
    await page.getByTestId(`fitting-${fid}`).click()
    await page.getByTestId('fitting-price').fill(price!)
    await page.getByTestId('fitting-price').press('Enter')
  }
  await page.getByTestId('tab-budget').click()
  // Travaux de l'appartement de test : 480 € de peinture ; + 30 + 85 + 150 + 60 = 805 €.
  await expect(page.getByTestId('budget-works')).toHaveText(/805,00/)
  await expect(lines).toContainText('Prises à déposer')
  await expect(lines).not.toContainText('Prix à renseigner')
  await page.screenshot({ path: 'test-results/etape10-projet.png' })

  // Vue Existant : la prise déposée y est (non barrée), les points à créer n'y sont pas.
  await page.getByRole('button', { name: 'Existant', exact: true }).click()
  await expect(e1).toHaveAttribute('data-status', 'removed')
  await expect(page.getByTestId('fitting-e2')).toHaveCount(0)

  // 3D, puis enregistrement et rechargement : rien n'est perdu.
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await page.getByRole('button', { name: '2D+3D' }).click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape10-3d.png' })
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', {
    timeout: 5000,
  })
  const saved = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  expect(saved.schemaVersion).toBe(4)
  expect(saved.fittings.map((f: { kind: string; status: string; price: number }) => [f.kind, f.status, f.price])).toEqual([
    ['socket', 'removed', 3000],
    ['switch', 'new', 8500],
    ['water-supply', 'new', 15000],
    ['light', 'new', 6000],
  ])
  const versions = await page.request.get(`/api/projects/${id}/versions`).then((r) => r.json())
  expect(versions.length).toBeGreaterThan(0)
  await page.reload()
  await expect(page.getByTestId('project-name')).toHaveText('Ancien format')
  await page.getByRole('button', { name: 'Projet', exact: true }).click()
  await expect(page.getByTestId('fitting-e4')).toBeVisible()

  // Impression : les points sur le plan, leurs lignes dans le budget.
  await page.getByTestId('print-open').click()
  const preview = page.getByTestId('print-preview')
  await expect(preview).toContainText('Interrupteurs à créer')
  await expect(preview).toContainText('Prises à déposer')
  await page.screenshot({ path: 'test-results/etape10-impression.png', fullPage: true })
  await preview.getByRole('button', { name: 'Fermer' }).click()

  // Supprimer corrige une erreur : le point disparaît sans trace.
  await page.getByRole('button', { name: '2D', exact: true }).click()
  await page.getByTestId('fitting-e4').click()
  await page.keyboard.press('Delete')
  await expect(page.getByTestId('fitting-e4')).toHaveCount(0)
})
