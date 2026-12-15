import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill(name)
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText(name)
}

const csv = (lines: string[]) => Buffer.from('\uFEFF' + lines.join('\r\n') + '\r\n', 'utf-8')

const LIST = csv([
  'Nom;Largeur (cm);Profondeur (cm);Hauteur (cm);Prix (€);Date du prix;Type;Lien',
  'Canapé gris;210;95;85;1 234,50;01/12/2026;Canapé;https://exemple.fr/canape',
  'Lit 160;160;200;40;;;Lit double;',
  'Commode;quatre-vingts;45;90;;;;',
  'Lampe;30;30;160;49,90;;;',
])

const money = (s: string | null) => (s ?? '').replace(/[\u202f\u00a0]/g, ' ')
const mine = (page: Page) => page.locator('[data-testid^="catalog-product-"]')

test('liste CSV : aperçu, lignes fautives signalées, ajout en une opération, sans doublon ni sortie réseau', async ({ page }) => {
  await newProject(page, 'Liste de produits')
  const requests: string[] = []
  page.on('request', (r) => requests.push(r.url()))

  await page.getByTestId('csv-file').setInputFiles({ name: 'mes-meubles.csv', mimeType: 'text/csv', buffer: LIST })
  const dialog = page.getByTestId('csv-preview')
  await expect(dialog).toBeVisible()
  await expect(page.getByTestId('csv-summary')).toHaveText('3 produits à ajouter · 1 ligne à corriger')
  await expect(page.getByTestId('csv-errors')).toContainText('Ligne 4 : largeur illisible : « quatre-vingts »')
  const rows = page.getByTestId('csv-rows').locator('tbody tr')
  await expect(rows).toHaveCount(3)
  await expect(rows.nth(0)).toContainText('210 × 95 × 85')
  // Espaces fines insécables du format français : on les compare comme des espaces.
  await expect.poll(async () => money(await rows.nth(0).textContent())).toContain('1 234,50 €')
  // Un prix vide reste inconnu : jamais 0.
  await expect(rows.nth(1)).toContainText('à renseigner')
  await page.screenshot({ path: 'test-results/etape7-liste-apercu.png' })

  // Rien n'est ajouté avant validation.
  await expect(mine(page)).toHaveCount(0)
  await page.getByTestId('csv-confirm').click()
  await expect(dialog).toBeHidden()
  await page.getByTestId('fold-catalog-mine').click()
  await expect(mine(page)).toHaveCount(3)
  await expect(mine(page).first()).toContainText('Canapé gris')
  await page.getByTestId('csv-template').scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/etape7-liste-catalogue.png' })

  // Un seul Ctrl+Z retire tout l'import ; Ctrl+Y le rétablit.
  await page.keyboard.press('Control+z')
  await expect(mine(page)).toHaveCount(0)
  await page.keyboard.press('Control+y')
  await expect(mine(page)).toHaveCount(3)

  // Réimporter le même fichier (après correction de la ligne 4) : seuls les nouveaux produits sont ajoutés.
  const fixed = Buffer.from(LIST.toString('utf-8').replace('quatre-vingts', '80'), 'utf-8')
  await page.getByTestId('csv-file').setInputFiles({ name: 'mes-meubles.csv', mimeType: 'text/csv', buffer: fixed })
  await expect(page.getByTestId('csv-summary')).toHaveText('1 produit à ajouter · 3 déjà présents, ignorés')
  await page.getByTestId('csv-confirm').click()
  await expect(mine(page)).toHaveCount(4)

  // Un produit importé se pose comme les autres ; son prix inconnu est signalé dans le budget.
  await mine(page).filter({ hasText: 'Lit 160' }).click()
  const plan = (await page.getByRole('application', { name: 'Plan 2D' }).boundingBox())!
  await page.mouse.click(plan.x + plan.width / 2, plan.y + plan.height / 2)
  await expect(page.locator('[data-item-id]')).toHaveCount(1)
  await page.getByRole('button', { name: 'Budget' }).click()
  await expect(page.getByTestId('budget')).toContainText('Lit 160')
  await expect(page.getByTestId('budget')).toContainText('à renseigner')

  // Supprimer le meuble du plan garde le produit dans « Mes produits ».
  await page.keyboard.press('v')
  await page.locator('[data-item-id]').first().click()
  await page.keyboard.press('Delete')
  await expect(page.locator('[data-item-id]')).toHaveCount(0)
  await expect(mine(page)).toHaveCount(4)
  await expect(mine(page).filter({ hasText: 'Lit 160' })).toHaveCount(1)

  expect(requests.filter((u) => !u.startsWith('http://127.0.0.1:5173/'))).toEqual([])
})

test('un fichier sans les colonnes attendues est refusé avec un message clair', async ({ page }) => {
  await newProject(page, 'Liste invalide')
  await page.getByTestId('csv-file').setInputFiles({ name: 'autre.csv', mimeType: 'text/csv', buffer: csv(['Article;Prix', 'Canapé;100']) })
  await expect(page.getByRole('status').filter({ hasText: 'Colonnes manquantes : Nom, Largeur, Profondeur, Hauteur' })).toBeVisible()
  await expect(page.getByTestId('csv-preview')).toBeHidden()
})

test('le modèle se télécharge au format Excel français et se réimporte tel quel', async ({ page }) => {
  await newProject(page, 'Modèle CSV')
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByTestId('csv-template').click()])
  expect(download.suggestedFilename()).toBe('modele-produits.csv')
  const bytes = readFileSync((await download.path())!)
  // BOM UTF-8 : Excel affiche les accents ; point-virgule et fins de ligne Windows.
  expect([...bytes.subarray(0, 3)]).toEqual([0xef, 0xbb, 0xbf])
  const text = bytes.toString('utf-8')
  expect(text).toContain('Nom;Largeur (cm);Profondeur (cm);Hauteur (cm);Prix (€)')
  expect(text).toContain('\r\n')

  await page.getByTestId('csv-file').setInputFiles({ name: 'modele-produits.csv', mimeType: 'text/csv', buffer: bytes })
  await expect(page.getByTestId('csv-summary')).toHaveText('1 produit à ajouter')
  await expect(page.getByTestId('csv-rows')).toContainText('Exemple : canapé 3 places')
})
