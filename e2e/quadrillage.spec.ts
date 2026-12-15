import { expect, test } from '@playwright/test'

test('le quadrillage se masque par un bouton sur le plan, sans toucher au dessin ni à l’historique', async ({ page }) => {
  await page.goto('/')
  const fixture = (await import('../fixtures/appartement-test.json', { with: { type: 'json' } })).default
  const id = `quadrillage-${Date.now().toString(36)}`
  expect((await page.request.put(`/api/projects/${id}`, { data: { ...fixture, id } })).ok()).toBe(true)
  await page.goto(`/#/projet/${id}`)
  await expect(page.getByTestId('project-name')).toHaveText('Appartement de test')

  const toggle = page.getByTestId('grid-toggle')
  await expect(page.getByTestId('plan-grid')).toHaveCount(1)
  await expect(toggle).toHaveAttribute('aria-pressed', 'true')
  await expect(toggle).toHaveAccessibleName('Masquer le quadrillage')

  // Outil Mur actif : cliquer sur le bouton ne pose aucun point.
  await page.keyboard.press('m')
  await toggle.click()
  await expect(page.getByTestId('plan-grid')).toHaveCount(0)
  await expect(toggle).toHaveAccessibleName('Afficher le quadrillage')
  await page.mouse.move(400, 400)
  await expect(page.locator('[data-wall-id]')).toHaveCount(10)
  await expect(page.getByRole('button', { name: 'Annuler', exact: true })).toBeDisabled()
  await page.screenshot({ path: 'test-results/quadrillage-masque.png' })

  // Le choix est retenu après rechargement, puis on le réaffiche.
  await page.reload()
  await expect(page.getByTestId('plan-grid')).toHaveCount(0)
  await page.getByTestId('grid-toggle').click()
  await expect(page.getByTestId('plan-grid')).toHaveCount(1)
  await expect(page.getByRole('button', { name: 'Annuler', exact: true })).toBeDisabled()

  // Le motif garde des carreaux de 1 m (1 000 mm) à tout niveau de zoom.
  await page.getByRole('button', { name: 'Zoomer', exact: true }).click()
  await expect(page.getByTestId('plan-grid')).toHaveAttribute('data-step', '1000')
  await page.screenshot({ path: 'test-results/quadrillage-affiche.png' })
})
