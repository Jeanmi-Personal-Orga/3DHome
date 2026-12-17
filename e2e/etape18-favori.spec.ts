import { readFileSync } from 'node:fs'
import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { bookmarkletHref } from '../src/core/pageCapture'

// Les pages « Conforama » et « But » sont fournies par Playwright lui-même (page.route) : aucun vrai site n'est contacté.

async function newProject(page: Page, name: string) {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill(name)
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText(name)
}

/** Ouvre une page produit fictive sur une adresse de site marchand, puis clique sur le favori : renvoie l'onglet ouvert. */
async function clickBookmarklet(context: BrowserContext, href: string, url: string, html: string) {
  const shop = await context.newPage()
  await shop.route(url, (r) => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }))
  await shop.goto(url)
  const opened = context.waitForEvent('page')
  // Comme un clic sur le favori : le code s'exécute dans la page du produit.
  await shop.evaluate(decodeURIComponent(href.slice('javascript:'.length)))
  const app = await opened
  await app.waitForLoadState()
  return { shop, app }
}

test('favori « → Mon Plan 3D » : la page du produit, envoyée par le navigateur, remplit le formulaire', async ({ page, context }) => {
  await newProject(page, 'Favori')

  // Le favori est proposé dans « Ajouter depuis un lien ».
  await page.getByTestId('link-open').click()
  await page.getByTestId('link-browser').locator('summary').click()
  const bookmarklet = page.getByTestId('bookmarklet')
  await expect(bookmarklet).toHaveText('→ Mon Plan 3D')
  const href = (await bookmarklet.getAttribute('href'))!
  expect(href.startsWith('javascript:')).toBe(true)
  await page.screenshot({ path: 'test-results/etape18-favori.png' })
  // Un clic dans l'application ne fait rien.
  await bookmarklet.click()
  await expect(page.getByTestId('link-dialog')).toBeVisible()
  await page.getByTestId('link-dialog').getByRole('button', { name: 'Annuler' }).click()

  // Page produit complète, sur un site qui refuse la lecture automatique.
  const outside: string[] = []
  const url = 'https://www.conforama.fr/canape-fictif/p/123456'
  const { app } = await clickBookmarklet(context, href, url, readFileSync('fixtures/pages/complete.html', 'utf8'))
  app.on('request', (r) => {
    if (!r.url().startsWith('http://127.0.0.1:5173/')) outside.push(r.url())
  })
  // Le dernier projet s'ouvre, avec le formulaire prérempli ; l'adresse ne garde pas la page reçue.
  await expect(app.getByTestId('project-name')).toHaveText('Favori')
  await expect(app.getByTestId('link-form')).toBeVisible()
  expect(app.url()).toMatch(/#\/projet\/[a-z0-9-]+$/)
  await expect(app.locator('#link-name')).toHaveValue('Canapé Fictif 3 places, gris')
  await expect(app.locator('#link-width')).toHaveValue('210')
  await expect(app.locator('#link-depth')).toHaveValue('95')
  await expect(app.locator('#link-height')).toHaveValue('85')
  await expect(app.locator('#link-price')).toHaveValue('599')
  await expect(app.locator('#link-url')).toHaveValue(url)
  await expect(app.getByTestId('link-form')).toContainText('Lu dans : données produit de la page')
  await app.screenshot({ path: 'test-results/etape18-formulaire.png' })
  // Rien n'est ajouté sans validation ; la photo n'est pas téléchargée ici.
  await app.getByTestId('link-photo').uncheck()
  await app.getByTestId('link-add').click()
  await expect(app.getByTestId('link-dialog')).toBeHidden()
  await expect(app.locator('[data-testid^="catalog-product-"]')).toHaveCount(1)
  expect(outside).toEqual([])

  // Dimensions seulement dans un texte replié (onglet « Caractéristiques » fermé) : lues aussi.
  const folded = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>Bureau Fictif</title>
<meta property="og:title" content="Bureau Fictif chêne"><meta property="product:price:amount" content="149.99"></head>
<body><h1>Bureau Fictif chêne</h1><div style="display:none"><p>Dimensions : 140 x 70 x 75 cm</p></div><script>var x = "<p>Dimensions : 1 x 1 x 1 cm</p>"</script></body></html>`
  const second = await clickBookmarklet(context, href, 'https://www.but.fr/bureau-fictif/p/42', folded)
  await expect(second.app.getByTestId('link-form')).toBeVisible()
  await expect(second.app.locator('#link-name')).toHaveValue('Bureau Fictif chêne')
  await expect(second.app.locator('#link-price')).toHaveValue('149,99')
  await expect(second.app.locator('#link-width')).toHaveValue('140')
  await expect(second.app.locator('#link-height')).toHaveValue('75')
})

test('favori sans projet ouvert : l’accueil invite à ouvrir un projet, puis le formulaire s’ouvre', async ({ browser }) => {
  // Navigateur neuf : aucun « dernier projet » connu.
  const context = await browser.newContext({ baseURL: 'http://127.0.0.1:5173' })
  const home = await context.newPage()
  await home.goto('/')
  const href = bookmarkletHref('http://127.0.0.1:5173')
  const { app } = await clickBookmarklet(context, href, 'https://www.conforama.fr/canape-fictif/p/1', readFileSync('fixtures/pages/complete.html', 'utf8'))
  await expect(app.getByTestId('home-received')).toBeVisible()
  await app.getByLabel('Nom du projet').fill('Reçu')
  await app.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(app.getByTestId('link-form')).toBeVisible()
  await expect(app.locator('#link-name')).toHaveValue('Canapé Fictif 3 places, gris')
  await context.close()
})
