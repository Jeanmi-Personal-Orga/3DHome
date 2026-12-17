import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

/**
 * Plan dessiné dans une toile du navigateur : 800 × 600 px, deux pièces séparées par un mur, des noms et une surface
 * écrits comme sur un plan d'agence. 10 mm par pixel : le pixel (px, py) est au point (px × 10 ; py × 10) mm.
 */
async function planPng(page: Page, names = true): Promise<Buffer> {
  const url = await page.evaluate((names) => {
    const c = document.createElement('canvas')
    c.width = 800
    c.height = 600
    const g = c.getContext('2d')!
    g.fillStyle = '#fff'
    g.fillRect(0, 0, 800, 600)
    g.strokeStyle = '#222'
    g.lineWidth = 20
    g.strokeRect(100, 100, 600, 400)
    g.beginPath()
    g.moveTo(450, 100)
    g.lineTo(450, 500)
    g.stroke()
    g.fillStyle = '#222'
    g.textAlign = 'center'
    if (!names) {
      g.font = '22px sans-serif'
      g.fillText('12,50 m²', 575, 330)
      return c.toDataURL('image/png')
    }
    g.font = 'bold 30px sans-serif'
    g.fillText('SÉJOUR', 275, 290)
    g.fillText('CH. 2', 575, 290)
    g.font = '22px sans-serif'
    g.fillText('12,50 m²', 575, 330)
    return c.toDataURL('image/png')
  }, names)
  return Buffer.from(url.split(',')[1]!, 'base64')
}

/** Projet de deux pièces posées sur l'image `png` (mêmes murs que le dessin). */
async function openPlan(page: Page, png: Buffer, name: string) {
  const { id: imageId } = await (await page.request.post('/api/images', { data: png, headers: { 'content-type': 'image/png' } })).json()

  const id = `noms-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const p = JSON.parse(readFileSync('fixtures/appartement-test.json', 'utf8'))
  const node = (n: string, x: number, y: number) => ({ id: n, x, y })
  const wall = (w: string, a: string, b: string) => ({ id: w, a, b, thickness: 200, height: 2500, status: 'existing', structure: 'unknown', finishes: { existing: { left: null, right: null }, project: { left: null, right: null } } })
  Object.assign(p, {
    id,
    name,
    background: { imageId, mmPerPixel: 10, x: 0, y: 0, opacity: 0.6, locked: true },
    nodes: [node('n1', 1000, 1000), node('n2', 4500, 1000), node('n3', 7000, 1000), node('n4', 7000, 5000), node('n5', 4500, 5000), node('n6', 1000, 5000)],
    walls: [wall('w1', 'n1', 'n2'), wall('w2', 'n2', 'n3'), wall('w3', 'n3', 'n4'), wall('w4', 'n4', 'n5'), wall('w5', 'n5', 'n6'), wall('w6', 'n6', 'n1'), wall('w7', 'n2', 'n5')],
    openings: [],
    // La pièce de droite s'appelle déjà « Bureau » : sa proposition n'est pas cochée par défaut.
    roomLabels: [{ id: 'r1', x: 5700, y: 4000, name: 'Bureau', floor: null, view: 'existing' }],
    items: [],
    works: [],
  })
  mkdirSync('test-results/e2e-data/projects', { recursive: true })
  writeFileSync(`test-results/e2e-data/projects/${id}.json`, JSON.stringify(p))
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText(name)
}

test('noms des pièces lus sur l’image : proposés, cochés, appliqués en une opération', async ({ page }) => {
  test.setTimeout(90_000)
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))
  await page.goto('/')
  await openPlan(page, await planPng(page), 'Noms lus')

  await page.getByTestId('room-names-read').click()
  const list = page.getByTestId('room-names-list')
  await expect(list).toBeVisible({ timeout: 60_000 })
  await page.screenshot({ path: 'test-results/etape16-propositions.png' })
  const items = list.locator('li')
  await expect(items).toHaveCount(2)
  const sejour = items.filter({ hasText: 'Séjour' })
  const chambre = items.filter({ hasText: 'Chambre 2' })
  await expect(sejour).toContainText('sans nom')
  await expect(sejour.getByRole('checkbox')).toBeChecked()
  await expect(chambre).toContainText('aujourd’hui « Bureau »')
  await expect(chambre.getByRole('checkbox')).not.toBeChecked()

  // On coche aussi la chambre, puis on applique : une seule opération, annulable d'un coup.
  await chambre.getByRole('checkbox').check()
  await page.getByTestId('room-names-apply').click()
  const plan = page.getByRole('application', { name: 'Plan 2D' })
  await expect(plan).toContainText('Séjour')
  await expect(plan).toContainText('Chambre 2')
  await page.screenshot({ path: 'test-results/etape16-noms.png' })
  await page.getByRole('button', { name: 'Annuler' }).click()
  await expect(plan).not.toContainText('Chambre 2')
  await expect(plan).toContainText('Bureau')

  // Aucune adresse hors du serveur local.
  const outside = requests.filter((u) => !u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('blob:'))
  expect(outside).toEqual([])
  expect(requests.some((u) => u.endsWith('/ocr/fra.traineddata.gz'))).toBe(true)
})

test('une image sans nom de pièce : un message clair, rien n’est proposé', async ({ page }) => {
  await page.goto('/')
  await openPlan(page, await planPng(page, false), 'Sans noms')
  await page.getByTestId('room-names-read').click()
  await expect(page.getByRole('status').filter({ hasText: 'Aucun nom de pièce reconnu' })).toBeVisible({ timeout: 60_000 })
  await expect(page.getByTestId('room-names-list')).toHaveCount(0)
})
