import { writeFileSync } from 'node:fs'
import { expect, test } from '@playwright/test'

const money = (s: string | null) => (s ?? '').replace(/[\u202f\u00a0]/g, ' ')

test('variantes : dupliquer, modifier la copie, comparer côte à côte sans rien modifier', async ({ page }) => {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `variante-${Date.now().toString(36)}`
  expect((await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id, name: 'Cuisine fermée' } })).ok()).toBe(true)
  await page.reload()

  // Variante : une copie, renommée, où l'on casse la cloison w8 (100 €).
  const card = (name: string) => page.getByTestId('project-card').filter({ has: page.getByRole('heading', { name, exact: true }) })
  await card('Cuisine fermée').getByTestId('project-duplicate').click()
  await card('Cuisine fermée (copie)').getByRole('button', { name: 'Ouvrir' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Cuisine fermée (copie)')
  await page.keyboard.press('k')
  await page.getByTestId('wall-w8').click()
  await expect(page.getByTestId('wall-w8')).toHaveAttribute('data-status', 'demolished')
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  await page.getByRole('button', { name: '← Projets' }).click()

  const copy = card('Cuisine fermée (copie)')
  const before = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  await expect(page.getByTestId('compare-open')).toBeDisabled()
  await card('Cuisine fermée').getByTestId('compare-check').check()
  await copy.getByTestId('compare-check').check()
  await page.getByTestId('compare-open').click()

  const compare = page.getByTestId('compare')
  await expect(compare.getByTestId('compare-variant')).toHaveCount(2)
  await expect(compare.getByTestId('compare-variant').nth(0)).toContainText('Cuisine fermée')
  await expect(compare).toContainText('3 pièces')
  await expect(compare).toContainText('2 pièces')
  await expect(compare).toContainText('1 cassé')
  // Ligne présente dans une seule variante : « — » ailleurs ; prix inconnu : « à renseigner », jamais 0.
  const demo = compare.getByTestId('compare-row').filter({ hasText: 'Démolition du mur w8' })
  await expect(demo.locator('td').nth(0)).toHaveText('—')
  expect(money(await demo.locator('td').nth(1).textContent())).toContain('100,00 €')
  const ilot = compare.getByTestId('compare-row').filter({ hasText: 'Îlot fictif sans prix' })
  await expect(ilot.locator('td').nth(0)).toContainText('à renseigner')
  // Totaux provisoires (1 prix manquant) : 1 329 € et 1 429 € ; écart + 100 €, provisoire ; pas de « moins cher ».
  expect((await compare.getByTestId('compare-total').allTextContents()).map(money)).toEqual([
    'Provisoire : 1 329,00 €1 prix à renseigner',
    'Provisoire : 1 429,00 €1 prix à renseigner',
  ])
  expect(money(await compare.getByTestId('compare-delta').nth(1).textContent())).toBe('+100,00 € (provisoire)')
  await expect(compare.getByTestId('compare-cheapest')).toHaveCount(0)
  await expect(compare.getByTestId('compare-incomplete')).toBeVisible()
  await page.screenshot({ path: 'test-results/etape9-comparaison.png', fullPage: true })

  // Impression : pages A4.
  await page.emulateMedia({ media: 'print' })
  const pdf = await page.pdf({ format: 'A4', landscape: true, printBackground: true, preferCSSPageSize: true })
  writeFileSync('test-results/etape9-comparaison.pdf', pdf)
  const box = /\/MediaBox\s*\[\s*0 0 ([\d.]+) ([\d.]+)\s*\]/.exec(pdf.toString('latin1'))!
  expect([Math.round(Number(box[1])), Math.round(Number(box[2]))]).toEqual([842, 595])
  await page.emulateMedia({ media: 'screen' })

  // Rien n'a été modifié.
  expect(await page.request.get(`/api/projects/${id}`).then((r) => r.json())).toEqual(before)

  // Un rechargement rouvre la comparaison ; « Ouvrir » mène à la variante.
  await page.reload()
  await expect(compare.getByTestId('compare-variant')).toHaveCount(2)
  await compare.getByTestId('compare-variant').nth(1).getByRole('button', { name: 'Ouvrir' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Cuisine fermée (copie)')
})

test('tous les prix connus : le total le plus bas est signalé', async ({ page }) => {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const stamp = Date.now().toString(36)
  const priced = (id: string, price: number) => ({ ...fixture, id, name: id, products: fixture.products.map((p) => (p.id === 'p3' ? { ...p, price } : p)) })
  for (const [id, price] of [[`cher-${stamp}`, 90000], [`econome-${stamp}`, 20000]] as const)
    expect((await page.request.put(`/api/projects/${id}`, { data: priced(id, price) })).ok()).toBe(true)
  await page.goto(`/#/comparer/cher-${stamp},econome-${stamp}`)
  const compare = page.getByTestId('compare')
  await expect(compare.getByTestId('compare-cheapest')).toHaveCount(1)
  await expect(compare.getByTestId('compare-variant').nth(1)).toContainText('Le moins cher')
  // 2 029 € contre 1 329 € : − 700 €.
  expect(money(await compare.getByTestId('compare-delta').nth(1).textContent())).toBe('−700,00 €')
})
