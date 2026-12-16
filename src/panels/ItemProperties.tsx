/** Propriétés d'un objet posé (docs/INTERFACE.md) : nom, dimensions, rotation, hauteur de pose, prix, lien, couleur, « Je l'ai déjà ». */
import { useEffect, useMemo, useRef, useState } from 'react'
import { catalogEntry } from '../core/catalog'
import { formatMoney, moneyToInput, parseMoney } from '../core/format'
import { deleteItem, duplicateItem, itemConflicts, productOf, refreshPrice, resizeItem, rotateItem, updateItem, updateProduct } from '../core/furniture'
import { isPriceStale } from '../core/productImport'
import { api } from '../api'
import type { Item } from '../core/schema'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { useLibraryStore } from '../store/libraryStore'
import { sameProduct } from '../core/library'
import { levelViews } from '../core/levels'
import { ColorField, LengthField, reason as res, useEditable } from './fields'
import { useModel } from '../view3d/models'

/** Date du jour au format AAAA-MM-JJ, heure locale. */
function today(): string {
  const d = new Date()
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

const formatDate = (iso: string) => {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

export function ItemProperties({ item }: { item: Item }) {
  const project = useProjectStore((s) => s.project)!
  const apply = useProjectStore((s) => s.apply)
  const { select, notify } = useEditorStore.getState()
  const product = productOf(project, item)
  const unit = project.settings.displayUnit
  // Les fiches sont communes à tous les niveaux : les objets identiques se comptent partout.
  const doc = useProjectStore((s) => s.doc)
  const sharedBy = (doc ? levelViews(doc).flatMap(({ view }) => view.items) : project.items).filter((i) => i.productId === product.id).length
  const conflict = useMemo(() => itemConflicts(project).has(item.id), [project, item.id])
  const library = useLibraryStore((s) => s.library)
  const [refreshing, setRefreshing] = useState(false)
  const modelState = useModel(product.modelId)
  const [uploading, setUploading] = useState(false)
  const modelInput = useRef<HTMLInputElement>(null)
  /** Envoie le fichier choisi ; le serveur le refuse avec un message clair s'il n'est pas un GLB autonome. */
  const chooseModel = async (input: HTMLInputElement) => {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (!/\.glb$/i.test(file.name)) return notify('Choisis un fichier .glb (glTF binaire). Un fichier .gltf, .obj ou .fbx doit d’abord être exporté en .glb.')
    setUploading(true)
    try {
      const { id } = await api.uploadModel(file)
      const r = apply((p) => updateProduct(p, product.id, { modelId: id }, today()))
      if (r.ok) notify(`Modèle 3D ajouté à « ${product.name} ».`)
    } catch (e) {
      notify(e instanceof Error ? `Modèle refusé : ${e.message}` : 'Modèle refusé.')
    } finally {
      setUploading(false)
    }
  }
  /** Relit la page de CE produit (un seul à la fois) et note le prix du jour ; un refus laisse le prix tel quel. */
  const refresh = async () => {
    if (!product.url) return
    setRefreshing(true)
    try {
      const r = await api.previewProduct(product.url)
      if (!r.ok) return notify(`${r.message} Le prix n’a pas changé.`)
      const cents = r.preview.price?.value
      if (!cents) return notify('Aucun prix trouvé sur la page. Le prix n’a pas changé : renseigne-le toi-même.')
      const before = product.price
      const res2 = apply((p) => refreshPrice(p, product.id, cents, today()))
      if (!res2.ok) return notify(res2.reason)
      notify(cents === before ? `Prix vérifié : toujours ${formatMoney(cents)}.` : `Prix mis à jour : ${formatMoney(cents)} (avant : ${before === null ? 'inconnu' : formatMoney(before)}).`)
    } catch {
      notify('Lecture impossible. Le prix n’a pas changé.')
    } finally {
      setRefreshing(false)
    }
  }
  // Déjà dans la bibliothèque, modèle 3D compris : sinon « Garder » lui donne ce modèle.
  const inLibrary = !!library?.products.some((x) => sameProduct(x, product) && (!product.modelId || x.modelId === product.modelId))

  // Chaque enregistrement vise l'objet et la fiche affichés au moment de la frappe (voir useEditable).
  const name = useEditable(product.name)
  const saveName = (productId: string, before: string) => (text: string) => {
    if (text.trim() === before) return
    const r = apply((p) => updateProduct(p, productId, { name: text.trim() }, today()))
    if (!r.ok) {
      notify(r.reason)
      name.reset()
    }
  }

  const price = useEditable(moneyToInput(product.price))
  const [priceError, setPriceError] = useState<string | null>(null)
  useEffect(() => setPriceError(null), [product.id])
  const savePrice = (productId: string, before: number | null) => (text: string) => {
    const v = parseMoney(text)
    if (v === undefined) return setPriceError('Indique un prix en euros, par exemple 249,90. Laisse vide si tu ne le connais pas.')
    setPriceError(null)
    if (v !== before) apply((p) => updateProduct(p, productId, { price: v }, today()))
  }

  const url = useEditable(product.url ?? '')
  const saveUrl = (productId: string, before: string | null) => (text: string) => {
    const v = text.trim() || null
    if (v !== before) apply((p) => updateProduct(p, productId, { url: v }, today()))
  }

  const rotation = useEditable(String(Math.round(item.rotation * 10) / 10).replace('.', ','))
  const saveRotation = (itemId: string, before: number) => (text: string) => {
    const v = Number(text.replace(',', '.'))
    if (!Number.isFinite(v)) return rotation.reset()
    // L'affichage est arrondi au dixième : une valeur inchangée ne réécrit pas l'angle exact.
    if (Math.abs(v - before) >= 0.05) apply((p) => updateItem(p, itemId, { rotation: v }))
  }
  const enter = (f: { commit: () => void }) => (e: React.KeyboardEvent) => e.key === 'Enter' && f.commit()

  return (
    <section aria-labelledby="item-props-title" className="panel-section" data-testid="item-properties">
      <h2 id="item-props-title">Objet</h2>
      {conflict && (
        <p className="callout callout-warning" data-testid="item-conflict">
          ⚠ Cet objet chevauche un mur ou un autre objet. Déplace-le si ce n’est pas voulu.
        </p>
      )}
      {product.imageId && <img className="item-photo" src={`/api/images/${encodeURIComponent(product.imageId)}`} alt={`Photo : ${product.name}`} data-testid="item-photo" />}
      <div className="field">
        <label htmlFor="item-name">Nom</label>
        <input id="item-name" value={name.text} onChange={(e) => name.edit(e.target.value, saveName(product.id, product.name))} onBlur={name.commit} onKeyDown={enter(name)} />
        {catalogEntry(product.category) && <span className="help">Type : {catalogEntry(product.category)!.name}</span>}
      </div>

      <LengthField id="item-width" label="Largeur" mm={product.width} unit={unit} onCommit={(v) => res(apply((p) => resizeItem(p, item.id, { width: v })))} />
      <LengthField id="item-depth" label="Profondeur" mm={product.depth} unit={unit} onCommit={(v) => res(apply((p) => resizeItem(p, item.id, { depth: v })))} />
      <LengthField id="item-height" label="Hauteur" mm={product.height} unit={unit} onCommit={(v) => res(apply((p) => resizeItem(p, item.id, { height: v })))} />
      {sharedBy > 1 && <p className="hint">Changer les dimensions ne modifie que cet objet. Les {sharedBy - 1} autres identiques gardent les leurs.</p>}

      <div className="field">
        <label htmlFor="item-rotation">Rotation (degrés)</label>
        <div className="row">
          <input
            id="item-rotation"
            inputMode="decimal"
            value={rotation.text}
            style={{ flex: 1, minWidth: 0 }}
            onChange={(e) => rotation.edit(e.target.value, saveRotation(item.id, item.rotation))}
            onBlur={rotation.commit}
            onKeyDown={enter(rotation)}
          />
          <button type="button" className="btn" onClick={() => apply((p) => rotateItem(p, item.id, 90))} title="Touche R">
            Tourner de 90°
          </button>
        </div>
      </div>
      <LengthField
        id="item-elevation"
        label="Hauteur de pose"
        mm={item.elevation}
        unit={unit}
        allowZero
        onCommit={(v) => res(apply((p) => updateItem(p, item.id, { elevation: v })))}
      />

      <div className={`field${priceError ? ' has-error' : ''}`}>
        <label htmlFor="item-price">Prix (€)</label>
        <input
          id="item-price"
          inputMode="decimal"
          value={price.text}
          placeholder="Prix à renseigner"
          onChange={(e) => price.edit(e.target.value, savePrice(product.id, product.price))}
          onBlur={price.commit}
          onKeyDown={enter(price)}
          data-testid="item-price"
        />
        {!priceError && product.price !== null && isPriceStale(product.priceDate, today()) && (
          <div className="stale-box" data-testid="item-price-stale">
            <span className="stale">⚠ Prix à vérifier</span> : noté le {formatDate(product.priceDate!)}, il y a plus de 30 jours.
            {product.url && (
              <button type="button" className="btn btn-small" disabled={refreshing} onClick={() => void refresh()} data-testid="item-price-refresh">
                {refreshing ? 'Lecture de la page…' : 'Actualiser le prix'}
              </button>
            )}
          </div>
        )}
        {priceError ? (
          <span className="error">{priceError}</span>
        ) : (
          <span className="help">
            {product.price === null
              ? 'Prix inconnu : le total reste provisoire tant qu’il n’est pas renseigné.'
              : `${formatMoney(product.price)}${product.priceDate ? `, noté le ${formatDate(product.priceDate)}` : ''}.`}
            {sharedBy > 1 && ` Le nom et le prix valent pour les ${sharedBy} objets identiques.`}
          </span>
        )}
      </div>

      <div className="field">
        <label htmlFor="item-url">Lien</label>
        <input
          id="item-url"
          type="url"
          value={url.text}
          placeholder="https://…"
          onChange={(e) => url.edit(e.target.value, saveUrl(product.id, product.url))}
          onBlur={url.commit}
          onKeyDown={enter(url)}
        />
      </div>

      <div className="field" data-testid="item-model">
        <span className="field-title">Modèle 3D</span>
        <input ref={modelInput} type="file" accept=".glb,model/gltf-binary" hidden onChange={(e) => void chooseModel(e.target)} data-testid="item-model-file" />
        {product.modelId ? (
          <>
            <span className="help" data-testid="item-model-status">
              {modelState?.status === 'error'
                ? '⚠ Modèle illisible : les formes simples restent affichées en 3D. Choisis un autre fichier .glb.'
                : modelState?.status === 'ready'
                  ? `✓ Modèle personnel, à l’échelle de l’objet${sharedBy > 1 ? ` (pour les ${sharedBy} objets identiques)` : ''}.`
                  : 'Lecture du modèle…'}
            </span>
            <div className="row">
              <button type="button" className="btn btn-small" disabled={uploading} onClick={() => modelInput.current?.click()} data-testid="item-model-choose">
                {uploading ? 'Envoi du modèle…' : 'Remplacer…'}
              </button>
              <button type="button" className="btn btn-small" onClick={() => apply((p) => updateProduct(p, product.id, { modelId: null }, today()))} data-testid="item-model-remove">
                Retirer le modèle
              </button>
            </div>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-small" disabled={uploading} onClick={() => modelInput.current?.click()} data-testid="item-model-choose">
              {uploading ? 'Envoi du modèle…' : 'Choisir un fichier .glb…'}
            </button>
            <span className="help">Ton propre modèle (GLB, 50 Mo au plus, textures comprises) remplace les formes simples en 3D. Il est agrandi ou réduit sans déformation pour tenir dans les dimensions ci-dessus.</span>
          </>
        )}
      </div>

      <ColorField id="item-color" label="Couleur" color={product.color} fallback={product.color} onCommit={(c) => apply((p) => updateProduct(p, product.id, { color: c }, today()))} />

      <div className="field">
        {inLibrary ? (
          <span className="help" data-testid="item-in-library">
            ✓ Dans ma bibliothèque : disponible dans tous tes projets.
          </span>
        ) : (
          <button
            type="button"
            className="btn"
            disabled={!library}
            onClick={async () => {
              const r = await useLibraryStore.getState().add([product])
              if (r?.added) notify(`« ${product.name} » est gardé dans ta bibliothèque, pour tous tes projets.`)
            }}
            data-testid="item-keep"
          >
            Garder dans ma bibliothèque
          </button>
        )}
      </div>

      <label className="check">
        <input type="checkbox" checked={item.owned} onChange={(e) => apply((p) => updateItem(p, item.id, { owned: e.target.checked }))} data-testid="item-owned" />
        Je l’ai déjà
      </label>
      {item.owned && <p className="hint">Cet objet n’est pas compté dans le budget.</p>}

      <div className="row">
        <button
          type="button"
          className="btn"
          title="Ctrl+D"
          onClick={() => {
            const r = apply((p) => duplicateItem(p, item.id))
            if (r.ok) select({ kind: 'item', id: r.value.itemId })
          }}
        >
          Dupliquer
        </button>
        <button
          type="button"
          className="btn btn-danger"
          title="Suppr"
          onClick={() => {
            if (apply((p) => deleteItem(p, item.id)).ok) select(null)
          }}
        >
          Supprimer
        </button>
      </div>
    </section>
  )
}
