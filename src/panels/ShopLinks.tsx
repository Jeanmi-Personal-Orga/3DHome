/** Liens vers la recherche des enseignes : ouverts par le navigateur, dans un nouvel onglet, sans renvoyer d'origine. */
import { SHOPS, shopLink } from '../core/shops'

export function ShopLinks({ words, testId }: { words: string; testId: string }) {
  return (
    <p className="shop-links" data-testid={testId}>
      Chercher « {words} » chez :{' '}
      {SHOPS.map((s, i) => {
        const { href, searches } = shopLink(s, words)
        return (
          <span key={s.id}>
            {i > 0 && ' · '}
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              title={searches ? `Ouvre la recherche « ${words} » sur ${s.name}, dans un nouvel onglet` : `Ouvre l’accueil de ${s.name} dans un nouvel onglet : cherche « ${words} » sur place`}
              data-shop={s.id}
            >
              {s.name}
            </a>
          </span>
        )
      })}
    </p>
  )
}
