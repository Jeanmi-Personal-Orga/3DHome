import { expect, test, type Page } from '@playwright/test'
import { encodePng } from './png'

/**
 * Pièce à pan coupé, 480 × 400 px, murs de 20 px : axes (30, 30) → (350, 30) → (450, 130) → (450, 370) → (30, 370).
 * Le pan coupé fait 45° ; un meuble en traits fins, posé de biais, ne doit pas compter.
 */
function cutCornerPng(): Buffer {
  const axes: [number, number][] = [
    [30, 30],
    [350, 30],
    [450, 130],
    [450, 370],
    [30, 370],
  ]
  const bars = axes.map((a, i) => ({ a, b: axes[(i + 1) % axes.length]!, t: 20, g: 170 }))
  bars.push({ a: [90, 300], b: [190, 200], t: 3, g: 40 })
  bars.push({ a: [120, 330], b: [220, 230], t: 3, g: 40 })
  return encodePng(480, 400, (x, y) => {
    for (const { a, b, t, g } of bars) {
      const len = Math.hypot(b[0] - a[0], b[1] - a[1])
      const ux = (b[0] - a[0]) / len
      const uy = (b[1] - a[1]) / len
      const dx = x + 0.5 - a[0]
      const dy = y + 0.5 - a[1]
      const along = dx * ux + dy * uy
      const across = -dx * uy + dy * ux
      const extend = t > 5 ? t / 2 : 0
      if (along >= -extend && along <= len + extend && Math.abs(across) <= t / 2) return [g, g, g]
    }
    return [252, 248, 229]
  })
}

async function onImage(page: Page, px: number, py: number, imageWidth: number) {
  const box = (await page.getByTestId('background-image').boundingBox())!
  const k = box.width / imageWidth
  return { x: box.x + px * k, y: box.y + py * k }
}

test('murs en biais : le pan coupé est lu sur l’image, raccordé, et la pièce a la bonne surface', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill('Pan coupé')
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Pan coupé')
  const id = decodeURIComponent(page.url().split('/projet/')[1]!)

  // Mise à l'échelle : axe du mur de gauche → début du pan coupé, 320 px pour 6,4 m → 20 mm par pixel.
  await page.getByTestId('bg-file').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: cutCornerPng() })
  await expect(page.getByTestId('calibration-steps')).toBeVisible()
  const a = await onImage(page, 30, 30, 480)
  const b = await onImage(page, 350, 30, 480)
  await page.mouse.click(a.x, a.y)
  await page.mouse.click(b.x, b.y)
  await page.getByLabel('Distance réelle (m)').fill('6,4')
  await page.getByRole('button', { name: 'Appliquer' }).click()
  await expect(page.getByTestId('bg-scale')).toHaveText('Échelle : 1 pixel = 20 mm')
  await page.getByRole('button', { name: 'Recentrer le plan' }).click()

  await page.keyboard.press('m')
  await page.getByTestId('mode-auto').click()
  await page.getByTestId('detect-walls').click()
  await expect(page.getByTestId('proposal')).toHaveCount(5)
  await page.screenshot({ path: 'test-results/etape12-propositions.png' })

  // Le pan coupé se sélectionne : épaisseur lue 40 cm (20 px × 20 mm), à 1 cm près.
  const p = await onImage(page, 400, 80, 480)
  await page.keyboard.press('v')
  await page.mouse.click(p.x, p.y)
  await expect(page.getByTestId('proposal-selected')).toContainText(/épaisseur (39|40|41) cm/)

  await page.getByTestId('proposals-accept-all').click()
  await expect(page.locator('[data-wall-id]')).toHaveCount(5)
  await expect(page.getByTestId('room')).toHaveCount(1)
  // Intérieur : 400 × 320 px moins le triangle du pan coupé (côtés 94,14 px), à 20 mm par pixel : 49,43 m².
  const leg = 440 - (40 + 320 - 10 * Math.SQRT2)
  const expected = ((400 * 320 - (leg * leg) / 2) * 400) / 1e6
  const text = (await page.getByTestId('total-area').textContent())!.replace(/[\u202f\u00a0]/g, ' ')
  const area = Number(/Surface ([\d ,]+) m²/.exec(text)![1]!.replace(/ /g, '').replace(',', '.'))
  expect(Math.abs(area - expected) / expected).toBeLessThan(0.01)
  await page.screenshot({ path: 'test-results/etape12-murs.png' })

  // Un seul nœud par angle : 5 murs, 5 nœuds.
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  const saved = await page.request.get(`/api/projects/${id}`).then((r) => r.json())
  expect(saved.walls).toHaveLength(5)
  expect(saved.nodes).toHaveLength(5)

  await page.getByTestId('layout-split').click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape12-3d.png' })
})
