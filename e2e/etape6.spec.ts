import { existsSync, readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { encodePng } from './png'

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill(name)
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText(name)
  return decodeURIComponent(page.url().split('/projet/')[1]!)
}

/** Plan synthétique 480 × 240 px : deux pièces, murs de 20 px, cloison percée d'une porte, fenêtre, meuble et texte fins. */
function planPng(): Buffer {
  const rects: [number, number, number, number, number][] = [
    [20, 20, 440, 20, 170],
    [20, 200, 440, 20, 170],
    [20, 20, 20, 200, 170],
    [440, 20, 20, 200, 170],
    [230, 20, 20, 70, 170],
    [230, 150, 20, 70, 170],
    [300, 20, 80, 20, 255],
    [300, 28, 80, 2, 60],
    [60, 60, 100, 2, 40],
    [60, 120, 100, 2, 40],
    [60, 60, 2, 62, 40],
    [158, 60, 2, 62, 40],
    [300, 100, 3, 12, 30],
    [306, 100, 6, 3, 30],
  ]
  return encodePng(480, 240, (x, y) => {
    let c: [number, number, number] = [252, 248, 229]
    for (const [x0, y0, w, h, g] of rects) if (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h) c = [g, g, g]
    return c
  })
}

/** Pixel de l'image de fond → position à l'écran. */
async function onImage(page: Page, px: number, py: number, imageWidth: number) {
  const box = (await page.getByTestId('background-image').boundingBox())!
  const k = box.width / imageWidth
  return { x: box.x + px * k, y: box.y + py * k }
}

async function importAndCalibrate(page: Page, png: Buffer, width: number, from: [number, number], to: [number, number], meters: string) {
  await page.getByTestId('bg-file').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: png })
  await expect(page.getByTestId('calibration-steps')).toBeVisible()
  const a = await onImage(page, from[0], from[1], width)
  const b = await onImage(page, to[0], to[1], width)
  await page.mouse.click(a.x, a.y)
  await page.mouse.click(b.x, b.y)
  await page.getByLabel('Distance réelle (m)').fill(meters)
  await page.getByRole('button', { name: 'Appliquer' }).click()
  await expect(page.getByTestId('calibration-steps')).toHaveCount(0)
  // L'image a changé de taille : on la recadre pour l'avoir entière à l'écran.
  await page.getByRole('button', { name: 'Recentrer le plan' }).click()
}

const project = async (page: Page, id: string) => {
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  return (await (await page.request.get(`/api/projects/${id}`)).json()) as {
    walls: { a: string; b: string; thickness: number }[]
    nodes: { id: string; x: number; y: number }[]
  }
}

test('mode Automatique : indisponible sans mise à l’échelle, détection, validation, un seul Ctrl+Z, aucune sortie réseau', async ({ page }) => {
  await newProject(page, 'Détection')
  await page.keyboard.press('m')
  await expect(page.getByTestId('tracing-badge')).toHaveText('Tracé manuel')
  await expect(page.getByTestId('mode-auto')).toBeDisabled()
  await expect(page.getByTestId('auto-unavailable')).toContainText('Importe d’abord une image')

  // Image importée mais pas encore à l'échelle : toujours indisponible.
  await page.getByTestId('bg-file').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: planPng() })
  await expect(page.getByTestId('background-image')).toBeAttached()
  await page.keyboard.press('m')
  await expect(page.getByTestId('auto-unavailable')).toContainText('Mets d’abord l’image à l’échelle')
  await page.keyboard.press('v')

  // Axe du mur de gauche à celui de droite : 420 px pour 6,3 m → 15 mm par pixel.
  await page.getByRole('button', { name: 'Mettre à l’échelle' }).click()
  const a = await onImage(page, 30, 30, 480)
  const b = await onImage(page, 450, 30, 480)
  await page.mouse.click(a.x, a.y)
  await page.mouse.click(b.x, b.y)
  await page.getByLabel('Distance réelle (m)').fill('6,3')
  await page.getByRole('button', { name: 'Appliquer' }).click()
  await expect(page.getByTestId('bg-scale')).toHaveText('Échelle : 1 pixel = 15 mm')

  await page.keyboard.press('m')
  await expect(page.getByTestId('mode-auto')).toBeEnabled()
  await page.getByTestId('mode-auto').click()
  await expect(page.getByTestId('tracing-badge')).toContainText('Tracé automatique')

  // Détection : aucune requête hors du serveur local.
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.getByTestId('detect-walls').click()
  await expect(page.getByTestId('proposal')).toHaveCount(5)
  expect(requests.every((u) => u.startsWith('http://127.0.0.1:5173/'))).toBe(true)
  // Rien n'est encore ajouté.
  await expect(page.locator('[data-wall-id]')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/etape6-propositions.png' })

  // Un mur proposé se sélectionne, se rejette.
  const p = await onImage(page, 240, 50, 480)
  await page.mouse.click(p.x, p.y)
  await expect(page.getByTestId('proposal-selected')).toContainText('épaisseur 30 cm')
  await page.getByTestId('proposal-reject').click()
  await expect(page.getByTestId('proposal')).toHaveCount(4)

  // Tout accepter : 4 murs raccordés en une pièce ; un seul Ctrl+Z retire tout.
  await page.getByTestId('proposals-accept-all').click()
  await expect(page.getByTestId('proposal')).toHaveCount(0)
  await expect(page.getByTestId('room')).toHaveCount(1)
  await expect(page.getByTestId('room-label')).toContainText('14,40 m²') // (420 − 20) × (180 − 20) px à 15 mm/px = 6,00 × 2,40 m
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-wall-id]')).toHaveCount(0)
})

test('tracé semi-automatique : le point s’accroche à l’axe du mur de l’image, avec son épaisseur', async ({ page }) => {
  const id = await newProject(page, 'Semi-automatique')
  await importAndCalibrate(page, planPng(), 480, [30, 30], [450, 30], '6,3')
  await page.keyboard.press('m')
  await page.getByTestId('mode-auto').click()
  // Clics un peu à côté de l'axe du mur du haut (y = 30 px).
  const a = await onImage(page, 100, 35, 480)
  const b = await onImage(page, 400, 25, 480)
  await page.mouse.move(a.x, a.y)
  await expect(page.getByTestId('snap-image')).toBeVisible()
  await page.mouse.click(a.x, a.y)
  await page.mouse.move(b.x, b.y)
  await page.mouse.click(b.x, b.y)
  await page.keyboard.press('Escape')
  await expect(page.locator('#new-wall-thickness')).toHaveValue('30')
  const p = await project(page, id)
  expect(p.walls).toHaveLength(1)
  expect(p.walls[0]!.thickness).toBe(300)
  // Axe : −150 + 30 × 15 = 300 mm.
  expect(p.nodes.map((n) => n.y)).toEqual([300, 300])
})

test('une image illisible renvoie vers le tracé manuel', async ({ page }) => {
  await newProject(page, 'Illisible')
  const blank = encodePng(300, 200, () => [255, 255, 255])
  await importAndCalibrate(page, blank, 300, [50, 100], [150, 100], '3')
  await page.keyboard.press('m')
  await page.getByTestId('mode-auto').click()
  await page.getByTestId('detect-walls').click()
  await expect(page.getByRole('status').filter({ hasText: 'Aucun mur n’a pu être lu' })).toBeVisible()
  await expect(page.getByTestId('mode-manual')).toHaveAttribute('aria-pressed', 'true')
})

const EXAMPLE = 'exemple/Pasted image.png'
test('plan d’exemple : les murs détectés donnent les six pièces', async ({ page }) => {
  test.skip(!existsSync(EXAMPLE), 'Plan d’exemple absent (dossier exemple/ non versionné).')
  await newProject(page, 'Plan d’exemple')
  // Axe du mur de gauche de la chambre à celui de droite : 155 px ≈ 3,19 m (échelle tirée de ses 15,72 m²).
  await importAndCalibrate(page, readFileSync(EXAMPLE), 602, [429, 33], [584, 33], '3,19')
  await page.keyboard.press('m')
  await page.getByTestId('mode-auto').click()
  await page.getByTestId('detect-walls').click()
  await expect(page.getByTestId('proposal')).toHaveCount(10)
  await page.getByTestId('proposals-accept-all').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/etape6-exemple-propositions.png' })
  await expect(page.getByTestId('proposals')).toContainText('avec 4 portes')
  await page.getByTestId('proposals-accept-all').click()
  await expect(page.getByTestId('room')).toHaveCount(6)
  await expect(page.locator('[data-opening-id]')).toHaveCount(4)
  await page.screenshot({ path: 'test-results/etape6-exemple-murs.png' })
  await page.getByTestId('layout-split').click()
  await page.waitForTimeout(800)
  await page.screenshot({ path: 'test-results/etape6-exemple-3d.png' })
})

/** Une pièce 480 × 320 px, murs de 20 px : fenêtre en haut (deux traits fins), porte en bas (arc), passage à droite. */
function openingsPng(): Buffer {
  const rects: [number, number, number, number, number][] = [
    [20, 20, 440, 20, 170],
    [20, 280, 440, 20, 170],
    [20, 20, 20, 280, 170],
    [440, 20, 20, 280, 170],
    [120, 20, 100, 20, 255],
    [120, 26, 100, 2, 60],
    [120, 32, 100, 2, 60],
    [280, 280, 80, 20, 255],
    [440, 120, 20, 60, 255],
  ]
  return encodePng(480, 320, (x, y) => {
    let c: [number, number, number] = [252, 248, 229]
    for (const [x0, y0, w, h, g] of rects) if (x >= x0 && x < x0 + w && y >= y0 && y < y0 + h) c = [g, g, g]
    // Porte : axe de rotation en (280, 280), battant vers le haut, arc de rayon 80 px.
    const d = Math.hypot(x - 280, y - 280)
    if (x >= 280 && y <= 280 && Math.abs(d - 80) < 1.2) c = [60, 60, 60]
    if (x >= 279 && x <= 281 && y >= 200 && y <= 280) c = [60, 60, 60]
    return c
  })
}

test('détection : portes, fenêtres et passages proposés avec les murs, percés à l’acceptation', async ({ page }) => {
  const id = await newProject(page, 'Ouvertures détectées')
  // 420 px d'axe en axe pour 8,4 m : 20 mm par pixel.
  await importAndCalibrate(page, openingsPng(), 480, [30, 30], [450, 30], '8,4')
  await page.keyboard.press('m')
  await page.getByTestId('mode-auto').click()
  await page.getByTestId('detect-walls').click()
  await expect(page.getByTestId('proposal')).toHaveCount(4)
  await expect(page.getByTestId('proposals')).toContainText('avec 1 porte, 1 fenêtre et 1 passage')
  await expect(page.locator('[data-testid="proposal-opening"][data-kind="door"]')).toHaveCount(1)
  await expect(page.locator('[data-testid="proposal-opening"][data-kind="window"]')).toHaveCount(1)
  await expect(page.getByTestId('proposals-openings')).toBeChecked()
  // Rien n'est ajouté avant validation.
  await expect(page.locator('[data-opening-id]')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/etape6-ouvertures-proposees.png' })

  await page.getByTestId('proposals-accept-all').click()
  await expect(page.getByRole('status').filter({ hasText: '3 ouvertures percées' })).toBeVisible()
  await expect(page.locator('[data-opening-id]')).toHaveCount(3)
  await page.screenshot({ path: 'test-results/etape6-ouvertures-percees.png' })
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  const p = (await (await page.request.get(`/api/projects/${id}`)).json()) as { openings: { kind: string; width: number }[] }
  expect(p.openings.map((o) => [o.kind, o.width]).sort()).toEqual([
    ['door', 1600],
    ['passage', 1200],
    ['window', 2000],
  ])

  // Un seul Ctrl+Z retire murs et ouvertures.
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-wall-id]')).toHaveCount(0)
  await expect(page.locator('[data-opening-id]')).toHaveCount(0)

  // Case décochée : les murs seuls.
  await page.keyboard.press('m')
  await page.getByTestId('detect-walls').click()
  await page.getByTestId('proposals-openings').uncheck()
  await page.getByTestId('proposals-accept-all').click()
  await expect(page.locator('[data-wall-id]')).not.toHaveCount(0)
  await expect(page.locator('[data-opening-id]')).toHaveCount(0)
})
