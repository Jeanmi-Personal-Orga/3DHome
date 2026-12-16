import { expect, test, type Page } from '@playwright/test'
import { makePng } from './png'

async function openExample(page: Page) {
  await page.goto('/')
  // Le premier test de étape 1 a déjà créé des projets : on passe par l'API pour l'exemple.
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `exemple-e2e-${Date.now().toString(36)}`
  const r = await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id } })
  expect(r.ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Appartement de test')
  return id
}

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill(name)
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText(name)
}

test('les pièces et surfaces de l’appartement de test s’affichent', async ({ page }) => {
  await openExample(page)
  await expect(page.getByTestId('room')).toHaveCount(3)
  const labels = page.getByTestId('room-label')
  await expect(labels.filter({ hasText: 'Séjour' })).toContainText('29,10 m²')
  await expect(labels.filter({ hasText: 'Chambre' })).toContainText('11,74 m²')
  await expect(labels.filter({ hasText: 'Salle de bain' })).toContainText('6,25 m²')
  await expect(page.getByTestId('total-area')).toContainText('Surface 47,10 m²')
  await page.screenshot({ path: 'test-results/etape2-exemple.png' })
})

test('nommer une pièce', async ({ page }) => {
  await openExample(page)
  const sejour = page.getByTestId('room-label').filter({ hasText: 'Séjour' })
  const box = (await sejour.boundingBox())!
  await page.mouse.click(box.x + box.width / 2, box.y - 60)
  await expect(page.getByTestId('room-area')).toHaveText('29,10 m²')
  await page.getByLabel('Nom').fill('Salon')
  await page.getByLabel('Nom').press('Enter')
  await expect(page.getByTestId('room-label').filter({ hasText: 'Salon' })).toContainText('29,10 m²')
})

test('poser une porte et une fenêtre, puis la déplacer le long du mur', async ({ page }) => {
  await openExample(page)
  await page.keyboard.press('f')
  const w3 = (await page.getByTestId('wall-w3').boundingBox())!
  await page.mouse.move(w3.x + w3.width / 2, w3.y + w3.height / 2)
  await expect(page.getByTestId('opening-ghost')).toBeAttached()
  await page.mouse.click(w3.x + w3.width / 2, w3.y + w3.height / 2)
  await expect(page.getByTestId('opening-o6')).toBeAttached()
  await expect(page.getByRole('heading', { name: 'Fenêtre o6' })).toBeVisible()

  await page.keyboard.press('p')
  const w10 = (await page.getByTestId('wall-w10').boundingBox())!
  await page.mouse.click(w10.x + w10.width / 2, w10.y + w10.height / 2)
  await expect(page.getByTestId('opening-o7')).toBeAttached()

  // Glisser la porte vers l'extrémité : elle s'arrête au bout du mur.
  await page.keyboard.press('v')
  const door = (await page.getByTestId('opening-o7').boundingBox())!
  await page.mouse.move(door.x + door.width / 2, door.y + door.height / 2)
  await page.mouse.down()
  await page.mouse.move(door.x + door.width / 2 + 600, door.y + door.height / 2, { steps: 5 })
  await page.mouse.up()
  const offset = page.getByLabel('Distance depuis l’extrémité du mur (m)')
  await expect(offset).toHaveValue('2,27') // w10 : 3200 mm − 100 mm (mur extérieur) − 830 mm
  await page.screenshot({ path: 'test-results/etape2-ouvertures.png' })
})

test('mise à l’échelle d’une image de plan, puis mesure', async ({ page }) => {
  await newProject(page, 'Échelle')
  await page.getByTestId('bg-file').setInputFiles({ name: 'plan.png', mimeType: 'image/png', buffer: makePng(1000, 600) })
  await expect(page.getByTestId('background-image')).toBeAttached()
  await expect(page.getByTestId('calibration-steps')).toBeVisible()
  const img = (await page.getByTestId('background-image').boundingBox())!
  // Deux points à 40 % de la largeur l'un de l'autre = 400 px de l'image.
  const y = img.y + img.height / 2
  const x1 = img.x + img.width * 0.2
  const x2 = img.x + img.width * 0.6
  await page.mouse.click(x1, y)
  await page.mouse.click(x2, y)
  await page.getByLabel('Distance réelle (m)').fill('4')
  await page.getByRole('button', { name: 'Appliquer' }).click()
  // 4 m pour 400 px → 10 mm par pixel
  await expect(page.getByTestId('bg-scale')).toHaveText('Échelle : 1 pixel = 10 mm')

  // Recommencer avec 2,5 m : l'image rétrécit autour du premier point.
  await page.getByRole('button', { name: 'Mettre à l’échelle' }).click()
  await page.mouse.click(x1, y)
  await page.mouse.click(x2, y)
  await page.getByLabel('Distance réelle (m)').fill('2,5')
  await page.getByRole('button', { name: 'Appliquer' }).click()
  await expect(page.getByTestId('bg-scale')).toHaveText('Échelle : 1 pixel = 6,25 mm')

  // Le second repère est maintenant à mi-chemin à l'écran ; la mesure donne la distance réelle.
  await page.keyboard.press('l')
  await page.mouse.click(x1, y)
  await page.mouse.click(x1 + (x2 - x1) * 0.625, y)
  await expect(page.getByTestId('measure')).toContainText('2,50 m')
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('measure')).toHaveCount(0)

  // L'image et l'échelle survivent au rechargement.
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
  await page.reload()
  await expect(page.getByTestId('background-image')).toBeAttached()
  await expect(page.getByTestId('bg-scale')).toHaveText('Échelle : 1 pixel = 6,25 mm')
})

test('une cloison qui ne ferme rien réduit la surface ; une pièce ouverte est signalée', async ({ page }) => {
  await newProject(page, 'Cloison')
  await page.keyboard.press('m')
  const box = (await page.getByTestId('plan').boundingBox())!
  const x0 = box.x + box.width / 2 - 150
  const y0 = box.y + box.height / 2 - 100
  const typeWall = async (toX: number, toY: number, len: string) => {
    await page.mouse.move(toX, toY)
    await page.keyboard.type(len)
    await page.keyboard.press('Enter')
  }
  await page.mouse.click(x0, y0)
  await typeWall(x0 + 200, y0, '4')
  await typeWall(x0 + 320, y0 + 200, '3')
  // Pièce encore ouverte : l'extrémité libre la plus proche est signalée.
  await page.keyboard.press('Escape')
  await expect(page.getByTestId('loose-end')).toHaveCount(1)
  await expect(page.getByTestId('room')).toHaveCount(0)
  // On la ferme en repartant de l'extrémité libre.
  const end = (await page.getByTestId('loose-end').boundingBox())!
  await page.mouse.click(end.x + end.width / 2, end.y + end.height / 2)
  await typeWall(x0 - 50, end.y + end.height / 2 + 5, '4')
  await typeWall(x0 - 5, y0 - 100, '3')
  await expect(page.getByTestId('room')).toHaveCount(1)
  await expect(page.getByTestId('loose-end')).toHaveCount(0)
  await expect(page.getByTestId('total-area')).toContainText('Surface 10,64 m²') // 3,80 × 2,80, murs de 20 cm

  // Cloison de 10 cm, du mur du haut vers le bas, longue de 1,50 m sur l'axe : elle ne ferme rien.
  await page.getByLabel('Épaisseur des nouveaux murs (cm)').fill('10')
  await page.getByLabel('Épaisseur des nouveaux murs (cm)').blur()
  const top = (await page.getByTestId('wall-w1').boundingBox())!
  await page.mouse.click(top.x + top.width / 2, top.y + top.height / 2)
  await typeWall(top.x + top.width / 2 + 2, top.y + 150, '1,5')
  await page.keyboard.press('Escape')
  // 10,64 − 1,40 × 0,10 = 10,50 m²
  await expect(page.getByTestId('total-area')).toContainText('Surface 10,50 m²')
  await expect(page.getByTestId('room')).toHaveCount(1)
  await page.screenshot({ path: 'test-results/etape2-cloison.png' })
})
