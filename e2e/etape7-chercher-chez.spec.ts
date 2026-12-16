import { expect, test } from '@playwright/test'

// Les liens ne sont pas cliqués : un test ne doit jamais ouvrir les vrais sites.
test('chaque catégorie propose « Chercher chez IKEA, But, Leroy Merlin » dans un nouvel onglet', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Nom du projet').fill('Chercher chez')
  await page.getByRole('button', { name: 'Nouveau projet' }).click()
  await expect(page.getByTestId('project-name')).toHaveText('Chercher chez')

  await page.getByTestId('fold-catalog-kitchen').click()
  const kitchen = page.getByTestId('shops-kitchen')
  await expect(kitchen).toContainText('Chercher « cuisine » chez : IKEA · But · Leroy Merlin')
  const link = (id: string) => kitchen.locator(`a[data-shop="${id}"]`)
  await expect(link('ikea')).toHaveAttribute('href', 'https://www.ikea.com/fr/fr/search/?q=cuisine')
  await expect(link('but')).toHaveAttribute('href', 'https://www.but.fr/')
  await expect(link('leroymerlin')).toHaveAttribute('href', 'https://www.leroymerlin.fr/')
  for (const id of ['ikea', 'but', 'leroymerlin']) {
    await expect(link(id)).toHaveAttribute('target', '_blank')
    await expect(link(id)).toHaveAttribute('rel', 'noopener noreferrer')
  }
  await kitchen.scrollIntoViewIfNeeded()
  await page.screenshot({ path: 'test-results/etape7-chercher-chez.png' })

  // Pendant une recherche, une ligne cherche les mots tapés.
  await page.getByLabel('Rechercher').fill('salle de bain')
  await expect(page.getByTestId('shops-query').locator('a[data-shop="ikea"]')).toHaveAttribute('href', 'https://www.ikea.com/fr/fr/search/?q=salle%20de%20bain')
  await page.getByLabel('Rechercher').fill('')
  await expect(page.getByTestId('shops-query')).toHaveCount(0)
})
