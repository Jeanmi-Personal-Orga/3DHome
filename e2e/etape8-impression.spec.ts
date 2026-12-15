import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

test('impression : plan avec pièces et surfaces, puis budget, sur des pages A4', async ({ page }) => {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `impression-${Date.now().toString(36)}`
  expect((await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id } })).ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Appartement de test')
  // La vraie fenêtre d'impression du navigateur ne s'ouvre pas pendant le test.
  await page.evaluate(() => {
    ;(window as unknown as { printed: number }).printed = 0
    window.print = () => void (window as unknown as { printed: number }).printed++
  })
  await page.getByTestId('view-project').click()
  const total = await page.getByTestId('status-total').locator('strong').textContent()

  await page.getByTestId('print-open').click()
  const preview = page.getByTestId('print-preview')
  await expect(preview.getByTestId('print-page')).toHaveCount(2)
  await expect(preview).toContainText('Plan du projet, avec les travaux · 3 pièces')
  await expect(preview).toContainText('Séjour')
  await expect(preview).toContainText('29,10 m²')
  await expect(preview.getByTestId('print-total')).toHaveText(total!)
  await page.screenshot({ path: 'test-results/etape8-apercu.png' })
  await page.getByTestId('print-go').click()
  expect(await page.evaluate(() => (window as unknown as { printed: number }).printed)).toBe(1)

  // Rendu imprimé réel : PDF A4 paysage, une page pour le plan, une pour le budget.
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ format: 'A4', landscape: true, printBackground: true, preferCSSPageSize: true })
  writeFileSync('test-results/etape8-impression.pdf', pdf)
  const pages = pdf.toString('latin1').match(/\/Type\s*\/Page[^s]/g) ?? []
  expect(pages).toHaveLength(2)
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf.toString('latin1'))!
  // A4 paysage : 842 × 595 points.
  expect([Math.round(Number(box[1])), Math.round(Number(box[2]))]).toEqual([842, 595])
  await page.emulateMedia({ media: 'screen' })

  // Fermer l'aperçu ne change rien au projet.
  await page.getByRole('button', { name: 'Fermer' }).click()
  await expect(preview).toHaveCount(0)
  await expect(page.getByRole('button', { name: 'Annuler', exact: true })).toBeDisabled()
})

test('capture de la 3D : une image PNG de la vue affichée', async ({ page }) => {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `capture-${Date.now().toString(36)}`
  expect((await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id } })).ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await page.getByTestId('layout-3d').click()
  await expect(page.locator('canvas')).toBeVisible()
  await page.waitForTimeout(800)
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('capture-3d').click()])
  expect(download.suggestedFilename()).toBe('Appartement de test - 3D.png')
  const path = 'test-results/etape8-capture-3d.png'
  await download.saveAs(path)
  const { readFileSync } = await import('node:fs')
  const png = readFileSync(path)
  expect(png.subarray(1, 4).toString()).toBe('PNG')
  // Largeur et hauteur (en-tête IHDR) : l'image a la taille de la vue, et n'est pas vide.
  expect(png.readUInt32BE(16)).toBeGreaterThan(300)
  expect(png.readUInt32BE(20)).toBeGreaterThan(200)
  expect(png.length).toBeGreaterThan(20_000)
})
