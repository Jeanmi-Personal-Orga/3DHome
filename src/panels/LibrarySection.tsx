/** « Ma bibliothèque » : produits gardés pour tous les projets. Poser l'un d'eux le copie dans le projet. */
import { useEffect } from 'react'
import { formatMoney } from '../core/format'
import { useEditorStore, type Placing } from '../store/editorStore'
import { useLibraryStore } from '../store/libraryStore'

const cm = (mm: number) => Math.round(mm / 10)

export function LibraryList({ match, forceOpen, placing }: { match: (name: string) => boolean; forceOpen: boolean; placing: Placing | null }) {
  const library = useLibraryStore((s) => s.library)
  const error = useLibraryStore((s) => s.error)
  const { startPlacing } = useEditorStore.getState()

  useEffect(() => {
    void useLibraryStore.getState().load()
  }, [])

  if (error) return <p className="hint error-text" data-testid="library-error">Bibliothèque indisponible : {error}</p>
  if (!library) return null
  const list = library.products.filter((p) => match(p.name))
  if (forceOpen && list.length === 0) return null
  if (library.products.length === 0)
    return <p className="hint" data-testid="library-empty">Vide pour l’instant. Garde un produit depuis ses propriétés, ou coche « Ajouter aussi à ma bibliothèque » en important une liste.</p>

  return (
    <ul className="catalog-list" data-testid="library-list">
      {list.map((p) => (
        <li key={p.id} className="library-item">
          <button
            type="button"
            className="btn catalog-item"
            aria-pressed={placing?.kind === 'library' && placing.product.id === p.id}
            onClick={() => startPlacing({ kind: 'library', product: p })}
            data-testid={`library-${p.id}`}
          >
            <span className="catalog-name">{p.name}</span>
            <span className="catalog-size">
              {cm(p.width)} × {cm(p.depth)} cm · {p.price === null ? 'prix ?' : formatMoney(p.price)}
            </span>
          </button>
          <button
            type="button"
            className="btn btn-small btn-icon"
            aria-label={`Retirer « ${p.name} » de ma bibliothèque`}
            title="Retirer de ma bibliothèque (les projets qui l’utilisent gardent leur copie)"
            onClick={() => void useLibraryStore.getState().remove(p.id)}
            data-testid={`library-remove-${p.id}`}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  )
}

export function useLibraryCount(match: (name: string) => boolean) {
  const library = useLibraryStore((s) => s.library)
  return library ? library.products.filter((p) => match(p.name)).length : 0
}
