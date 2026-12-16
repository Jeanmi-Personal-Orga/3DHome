import { expect, test, type Page } from '@playwright/test'

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill(name)
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText(name)
}

async function waitSaved(page: Page) {
  await expect(page.getByTestId('save-status')).toHaveText('✓ Enregistré', { timeout: 5000 })
}

test('l’appartement d’exemple s’ouvre et s’affiche', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Ouvrir l’appartement d’exemple' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Appartement de test')
  for (let i = 1; i <= 10; i++) await expect(page.getByTestId(`wall-w${i}`)).toBeVisible()
  for (let i = 1; i <= 5; i++) await expect(page.getByTestId(`opening-o${i}`)).toBeAttached()
  await page.screenshot({ path: 'test-results/exemple.png' })
})

test('je trace une pièce de 4 × 3 m en tapant les longueurs, et elle survit au rechargement', async ({ page }) => {
  await newProject(page, 'Pièce 4x3')
  await page.keyboard.press('m')
  const box = (await page.getByTestId('plan').boundingBox())!
  const x0 = box.x + box.width / 2 - 150
  const y0 = box.y + box.height / 2 - 100
  await page.mouse.move(x0, y0)
  await page.mouse.down()
  await page.mouse.up()
  // vers la droite, 4 m
  await page.mouse.move(x0 + 200, y0)
  await page.keyboard.type('4')
  await expect(page.getByTestId('typed-length')).toHaveText('4 m')
  await page.keyboard.press('Enter')
  // vers le bas, 3 m
  await page.mouse.move(x0 + 320, y0 + 200)
  await page.keyboard.type('3')
  await page.keyboard.press('Enter')
  // vers la gauche, 4 m
  await page.mouse.move(x0 - 50, y0 + 240)
  await page.keyboard.type('4')
  await page.keyboard.press('Enter')
  // vers le haut, 3 m : retour au point de départ, la pièce se ferme
  await page.mouse.move(x0 - 5, y0 - 100)
  await page.keyboard.type('3')
  await page.keyboard.press('Enter')

  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
  await waitSaved(page)
  // La pièce est fermée : 4 nœuds, chacun partagé par 2 murs, aux bonnes coordonnées.
  const id = new URL(page.url()).hash.split('/').pop()!
  const saved = await (await page.request.get(`/api/projects/${id}`)).json()
  expect(saved.nodes).toHaveLength(4)
  const [n1] = saved.nodes
  const rel = saved.nodes.map((n: { x: number; y: number }) => [n.x - n1.x, n.y - n1.y])
  expect(rel).toEqual([[0, 0], [4000, 0], [4000, 3000], [0, 3000]])
  // Le tracé est terminé : plus de mur fantôme qui suit la souris.
  await page.mouse.move(x0 + 50, y0 + 50)
  await expect(page.getByTestId('typed-length')).toHaveCount(0)
  await page.screenshot({ path: 'test-results/piece-4x3.png' })

  // Vérifier les longueurs exactes dans le panneau
  await page.keyboard.press('v')
  await page.getByTestId('wall-w1').click()
  await expect(page.getByLabel('Longueur (m)')).toHaveValue('4')
  await page.getByTestId('wall-w2').click()
  await expect(page.getByLabel('Longueur (m)')).toHaveValue('3')

  await page.reload()
  await expect(page.locator('[data-wall-id]')).toHaveCount(4)
  await page.getByTestId('wall-w4').click()
  await expect(page.getByLabel('Longueur (m)')).toHaveValue('3')
})

test('annuler et rétablir', async ({ page }) => {
  await newProject(page, 'Annuler')
  await page.keyboard.press('m')
  const box = (await page.getByTestId('plan').boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.click(cx, cy)
  await page.mouse.move(cx + 100, cy)
  await page.keyboard.type('2')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-wall-id]')).toHaveCount(1)
  await page.keyboard.press('Control+z')
  await expect(page.locator('[data-wall-id]')).toHaveCount(0)
  await page.keyboard.press('Control+Shift+z')
  await expect(page.locator('[data-wall-id]')).toHaveCount(1)
})

test('un mur qui touche un autre crée un nœud commun', async ({ page }) => {
  await newProject(page, 'Jonction')
  await page.keyboard.press('m')
  const box = (await page.getByTestId('plan').boundingBox())!
  const cx = box.x + box.width / 2
  const cy = box.y + box.height / 2
  await page.mouse.click(cx - 150, cy)
  await page.mouse.move(cx + 150, cy)
  await page.keyboard.type('4')
  await page.keyboard.press('Enter')
  await page.keyboard.press('Escape')
  // second mur qui part d'en bas et vient toucher le premier
  await page.mouse.click(cx, cy + 150)
  await page.mouse.click(cx, cy + 2) // accroché sur le premier mur
  await page.keyboard.press('Escape')
  await expect(page.locator('[data-wall-id]')).toHaveCount(3)
})

test('le serveur refuse une page d’un autre site', async ({ request }) => {
  const r = await request.get('http://127.0.0.1:5174/api/projects', { headers: { origin: 'https://exemple.com' } })
  expect(r.status()).toBe(403)
})
