import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { expect, test } from '@playwright/test'
import { encodePng } from './png'

const DATA = 'test-results/e2e-data'

test('exporter, supprimer, réimporter : projet identique, image comprise ; dupliquer', async ({ page }) => {
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  // Image de fond réelle, envoyée comme le ferait l'application.
  const png = encodePng(40, 30, (x, y) => ((x + y) % 7 ? [250, 248, 240] : [40, 40, 40]))
  await page.goto('/')
  const img = (await (await page.request.post('/api/images', { headers: { 'content-type': 'image/png' }, data: png })).json()) as { id: string }
  const id = `export-${Date.now().toString(36)}`
  const project = { ...fixture, id, name: 'Export complet', background: { imageId: img.id, mmPerPixel: 25, x: -100, y: 50, opacity: 0.4, locked: true } }
  expect((await page.request.put(`/api/projects/${id}`, { data: project })).ok()).toBe(true)
  await page.reload()

  const card = page.getByTestId('project-card').filter({ has: page.getByRole('heading', { name: 'Export complet', exact: true }) })
  const [download] = await Promise.all([page.waitForEvent('download'), card.getByTestId('project-export').click()])
  expect(download.suggestedFilename()).toBe('export-complet.monplan3d.json')
  const file = join(test.info().outputDir, 'export.json')
  await download.saveAs(file)

  // Supprimer l'original (et son image n'est plus utile), puis réimporter le fichier.
  page.once('dialog', (d) => void d.accept())
  await card.getByRole('button', { name: 'Supprimer' }).click()
  await expect(card).toHaveCount(0)
  await page.getByTestId('project-import-file').setInputFiles(file)
  await expect(page.getByTestId('home-notice')).toHaveText('Projet importé.')
  await expect(card).toHaveCount(1)
  const back = await (await page.request.get(`/api/projects/${id}`)).json()
  expect(back).toEqual(project)
  const image = await page.request.get(`/api/images/${img.id}`)
  expect(Buffer.from(await image.body()).equals(png)).toBe(true)

  // Réimporter à côté de l'original : rangé sous un autre nom, rien n'est écrasé.
  await page.getByTestId('project-import-file').setInputFiles(file)
  await expect(page.getByTestId('home-notice')).toContainText('sous un autre nom')
  await expect(page.getByTestId('project-card').filter({ hasText: 'Export complet (importé)' })).toHaveCount(1)

  // Dupliquer.
  await card.getByTestId('project-duplicate').click()
  await expect(page.getByTestId('project-card').filter({ hasText: 'Export complet (copie)' })).toHaveCount(1)

  // Un fichier qui n'est pas un export est refusé avec un message clair.
  const bad = join(test.info().outputDir, 'pas-un-export.json')
  writeFileSync(bad, JSON.stringify(fixture))
  await page.getByTestId('project-import-file').setInputFiles(bad)
  await expect(page.getByRole('alert')).toHaveText('Ce fichier n’est pas un projet exporté par Mon Plan 3D.')
  await page.screenshot({ path: 'test-results/etape8-projets.png' })
})

test('un fichier de projet abîmé n’est pas écrasé et une version précédente se restaure', async ({ page }) => {
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `abime-${Date.now().toString(36)}`
  await page.goto('/')
  for (const name of ['Avant la panne', 'Dernière version'])
    expect((await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id, name } })).ok()).toBe(true)
  const path = join(DATA, 'projects', `${id}.json`)
  writeFileSync(path, '{ "id": "coupé en pleine écriture')
  await page.reload()

  const card = page.getByTestId('project-card').filter({ hasText: id })
  await expect(card).toContainText('Fichier abîmé')
  // L'application n'écrit pas par-dessus.
  expect((await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id } })).status()).toBe(409)
  expect(readFileSync(path, 'utf8')).toBe('{ "id": "coupé en pleine écriture')

  await expect(card.getByTestId('project-versions')).toContainText('Avant la panne')
  await page.screenshot({ path: 'test-results/etape8-abime.png' })
  page.once('dialog', (d) => void d.accept())
  await card.getByTestId('version-restore').first().click()
  await expect(page.getByTestId('home-notice')).toContainText('« Avant la panne » est restauré')
  const restored = page.getByTestId('project-card').filter({ hasText: 'Avant la panne' })
  await restored.getByRole('button', { name: 'Ouvrir' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Avant la panne')
})
