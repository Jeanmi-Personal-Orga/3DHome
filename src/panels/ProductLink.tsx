/**
 * « Ajouter depuis un lien » (docs/SPEC.md § 5) : le serveur local lit cette seule page ; l'utilisateur vérifie et corrige
 * toujours avant d'ajouter. Si la lecture échoue, le même formulaire s'ouvre vide, avec le lien conservé.
 * « Saisir à la main » ouvre le formulaire sans aucune requête : fonctionne sans Internet.
 * Le bouton « → Mon Plan 3D », cliqué sur la page d'un produit dans le navigateur, envoie cette page : elle est lue
 * sans aucune requête vers le site, et le même formulaire s'ouvre.
 */
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { bookmarkletHref } from '../core/pageCapture'
import { RECEIVED_EVENT, takeReceived } from './received'
import { api, ApiError } from '../api'
import { CATALOG } from '../core/catalog'
import { lengthToInput, parseLength, parseMoney } from '../core/format'
import { SOURCE_LABELS, type PreviewResult, type Read } from '../core/productImport'
import { addProducts, type ProductDraft } from '../core/productCsv'
import { useEditorStore } from '../store/editorStore'
import { useLibraryStore } from '../store/libraryStore'
import { useProjectStore } from '../store/projectStore'

const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}
const OTHER = { category: 'other', color: '#c8c2b8' }

type Form = { name: string; type: string; width: string; depth: string; height: string; price: string; brand: string; url: string }
type Sources = Partial<Record<keyof Form, string>>
type Notice = { tone: 'info' | 'warning'; text: string }

const emptyForm = (url = ''): Form => ({ name: '', type: '', width: '', depth: '', height: '', price: '', brand: '', url })
const cmText = (r: Read<number>) => (r ? lengthToInput(r.value, 'cm') : '')
const eurText = (cents: number) => (cents / 100).toFixed(2).replace('.', ',').replace(/,00$/, '')

export function ProductLink() {
  const [open, setOpen] = useState(false)
  const [step, setStep] = useState<'url' | 'form'>('url')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [form, setForm] = useState<Form>(emptyForm())
  const [sources, setSources] = useState<Sources>({})
  const [notice, setNotice] = useState<Notice | null>(null)
  const [ambiguous, setAmbiguous] = useState(false)
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({})
  const [keep, setKeep] = useState(true)
  const [photoUrl, setPhotoUrl] = useState<string | null>(null)
  const [photo, setPhoto] = useState(true)
  const [sites, setSites] = useState<string[] | null>(null)
  const [sitesText, setSitesText] = useState('')
  const dialog = useRef<HTMLDialogElement>(null)
  const { notify } = useEditorStore.getState()

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (open && !d.open) d.showModal()
    if (!open && d.open) d.close()
  }, [open])

  const start = () => {
    setStep('url')
    setLink('')
    setForm(emptyForm())
    setSources({})
    setNotice(null)
    setErrors({})
    setAmbiguous(false)
    setOpen(true)
    api
      .getImportSites()
      .then((r) => {
        setSites(r.sites)
        setSitesText(r.sites.join('\n'))
      })
      .catch(() => setSites(null))
  }

  const manual = (url: string, n: Notice | null) => {
    setPhotoUrl(null)
    setForm(emptyForm(url))
    setSources({})
    setAmbiguous(false)
    setNotice(n)
    setStep('form')
  }

  const readPage = (url: string, read: () => Promise<PreviewResult>) => async () => {
    if (!url) return
    setBusy(true)
    let r: PreviewResult
    try {
      r = await read()
    } catch (e) {
      setBusy(false)
      return manual(url, { tone: 'warning', text: e instanceof ApiError ? e.message : 'Lecture impossible.' })
    }
    setBusy(false)
    if (!r.ok) return manual(r.url || url, { tone: 'warning', text: r.message })
    const p = r.preview
    const found = [p.name, p.price, p.width, p.depth, p.height].filter(Boolean).length
    setForm({
      name: p.name?.value ?? '',
      type: '',
      width: cmText(p.width),
      depth: cmText(p.depth),
      height: cmText(p.height),
      price: p.price ? eurText(p.price.value) : '',
      brand: p.brand?.value ?? '',
      url: r.url,
    })
    const src = (x: Read<unknown>) => (x ? SOURCE_LABELS[x.source] : undefined)
    setSources({ name: src(p.name), width: src(p.width), depth: src(p.depth), height: src(p.height), price: src(p.price), brand: src(p.brand) })
    setAmbiguous(p.dimensionsAmbiguous)
    setPhotoUrl(p.imageUrl?.value ?? null)
    setPhoto(true)
    setNotice(
      found === 0
        ? { tone: 'warning', text: 'La page a été lue, mais aucune information produit n’a été reconnue. Saisis-les toi-même.' }
        : { tone: 'info', text: 'Vérifie et corrige les valeurs lues avant d’ajouter : rien n’est ajouté sans ton accord.' },
    )
    setStep('form')
  }

  // Produit envoyé par le bouton « → Mon Plan 3D » : à l'ouverture du projet, ou plus tard dans cet onglet.
  const receive = useRef<() => void>(() => {})
  receive.current = () => {
    const page = takeReceived()
    if (!page) return
    start()
    setLink(page.url)
    void readPage(page.url, () => api.parseProduct(page.url, page.html))()
  }
  useEffect(() => {
    receive.current()
    const on = () => receive.current()
    window.addEventListener(RECEIVED_EVENT, on)
    return () => window.removeEventListener(RECEIVED_EVENT, on)
  }, [])

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setForm({ ...form, [k]: e.target.value })
    setErrors({ ...errors, [k]: undefined })
  }

  const submit = async () => {
    const err: Partial<Record<keyof Form, string>> = {}
    const name = form.name.trim()
    if (!name) err.name = 'Nom obligatoire.'
    const dims = { width: parseLength(form.width, 'cm'), depth: parseLength(form.depth, 'cm'), height: parseLength(form.height, 'cm') }
    for (const k of ['width', 'depth', 'height'] as const) if (!dims[k]) err[k] = 'Longueur en cm, par exemple 80 ou 80,5.'
    const price = parseMoney(form.price)
    if (price === undefined) err.price = 'Prix illisible : par exemple 1 234,50. Laisse vide s’il est inconnu.'
    let url: string | null = null
    if (form.url.trim()) {
      try {
        const u = new URL(form.url.trim())
        if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error()
        url = u.href
      } catch {
        err.url = 'Lien illisible.'
      }
    }
    setErrors(err)
    if (Object.keys(err).length > 0) return
    const entry = CATALOG.find((c) => c.key === form.type) ?? OTHER
    // Photo : seconde requête vers le site, seulement maintenant que l'utilisateur a validé. Un échec n'empêche pas l'ajout.
    let imageId: string | null = null
    let photoNote = ''
    if (photoUrl && photo) {
      setBusy(true)
      try {
        const r = await api.productImage(photoUrl)
        if (r.ok) imageId = r.id
        else photoNote = ` Photo non téléchargée : ${r.message}`
      } catch {
        photoNote = ' Photo non téléchargée.'
      } finally {
        setBusy(false)
      }
    }
    const draft: ProductDraft = {
      name,
      category: entry.category,
      width: dims.width!,
      depth: dims.depth!,
      height: dims.height!,
      price: price ?? null,
      priceDate: price == null ? null : today(),
      url,
      imageId,
      brand: form.brand.trim() || null,
      color: entry.color,
      modelId: null,
    }
    const r = useProjectStore.getState().apply((p) => addProducts(p, [draft]), { anyView: true })
    if (!r.ok) return notify(r.reason)
    let text = `« ${name} » est dans « Mes produits ». Clique sur le plan pour le poser.`
    if (keep) {
      const k = await useLibraryStore.getState().add([draft])
      if (k?.added) text += ' Il est aussi gardé dans ta bibliothèque.'
    }
    text += photoNote
    setOpen(false)
    useEditorStore.getState().startPlacing({ kind: 'product', productId: r.value.productIds[0]! })
    notify(text)
  }

  const saveSites = async () => {
    try {
      const r = await api.saveImportSites(sitesText.split(/[\n,;]+/))
      setSites(r.sites)
      setSitesText(r.sites.join('\n'))
      notify('Liste des sites enregistrée.')
    } catch (e) {
      notify(e instanceof ApiError ? e.message : 'Liste non enregistrée.')
    }
  }

  const field = (k: keyof Form, label: string, extra: Partial<React.InputHTMLAttributes<HTMLInputElement>> = {}) => (
    <div className={`field${errors[k] ? ' has-error' : ''}`}>
      <label htmlFor={`link-${k}`}>{label}</label>
      <input id={`link-${k}`} value={form[k]} onChange={set(k)} aria-invalid={!!errors[k]} {...extra} />
      {errors[k] ? <span className="error">{errors[k]}</span> : sources[k] && <span className="help source">Lu dans : {sources[k]}</span>}
    </div>
  )

  return (
    <>
      <button type="button" className="btn btn-small" onClick={start} data-testid="link-open">
        Ajouter depuis un lien
      </button>
      {createPortal(
        <dialog
          ref={dialog}
          className="dialog link-dialog"
          aria-labelledby="link-title"
          onCancel={(e) => {
            e.preventDefault()
            setOpen(false)
          }}
          data-testid="link-dialog"
        >
          {open && step === 'url' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const url = link.trim()
                void readPage(url, () => api.previewProduct(url))()
              }}
            >
              <h2 id="link-title">Ajouter un produit depuis un lien</h2>
              <div className="field">
                <label htmlFor="link-url">Lien de la page du produit</label>
                <input id="link-url" type="url" value={link} placeholder="https://www.ikea.com/fr/fr/p/…" onChange={(e) => setLink(e.target.value)} autoFocus data-testid="link-url" />
                <span className="help">Seule cette page est lue, par ton ordinateur, et seulement sur les sites de la liste. Rien n’est ajouté sans ton accord.</span>
              </div>
              <details className="link-browser" data-testid="link-browser">
                <summary>Le site refuse ? Utilise ton navigateur (tous les sites)</summary>
                <p>
                  Glisse ce bouton dans ta barre de favoris : <Bookmarklet />
                </p>
                <p className="help">
                  Ensuite, sur la page d’un produit (Conforama, But, Leroy Merlin…), clique sur ce favori : l’application s’ouvre avec le produit à vérifier. Rien n’est demandé au site : c’est ton
                  navigateur qui envoie la page que tu regardes, et seulement à cette application, sur ton ordinateur. La barre de favoris s’affiche avec Ctrl+Maj+B.
                </p>
              </details>
              <details className="link-sites">
                <summary>Sites lus ({sites ? sites.join(', ') : '…'})</summary>
                <label htmlFor="link-sites">Un site par ligne</label>
                <textarea id="link-sites" rows={5} value={sitesText} onChange={(e) => setSitesText(e.target.value)} data-testid="link-sites" />
                <button type="button" className="btn btn-small" onClick={() => void saveSites()} data-testid="link-sites-save">
                  Enregistrer la liste
                </button>
              </details>
              <div className="row">
                <button type="button" className="btn" onClick={() => setOpen(false)}>
                  Annuler
                </button>
                <button type="button" className="btn" onClick={() => manual(link.trim(), null)} data-testid="link-manual">
                  Saisir à la main
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy || !link.trim()} data-testid="link-read">
                  {busy ? 'Lecture de la page…' : 'Lire la page'}
                </button>
              </div>
            </form>
          )}
          {open && step === 'form' && (
            <form
              onSubmit={(e) => {
                e.preventDefault()
                void submit()
              }}
              data-testid="link-form"
            >
              <h2 id="link-title">Vérifier le produit</h2>
              {notice && (
                <p className={notice.tone === 'warning' ? 'callout callout-warning' : 'callout'} role="status" data-testid="link-notice">
                  {notice.text}
                </p>
              )}
              {field('name', 'Nom')}
              <div className="field">
                <label htmlFor="link-type">Type (forme en 3D)</label>
                <select id="link-type" value={form.type} onChange={set('type')}>
                  <option value="">Autre : bloc simple</option>
                  {CATALOG.map((c) => (
                    <option key={c.key} value={c.key}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="link-dims">
                {field('width', 'Largeur (cm)', { inputMode: 'decimal' })}
                {field('depth', 'Profondeur (cm)', { inputMode: 'decimal' })}
                {field('height', 'Hauteur (cm)', { inputMode: 'decimal' })}
              </div>
              <div className="row link-dims-help">
                {ambiguous && (
                  <span className="help" data-testid="link-ambiguous">
                    L’ordre des dimensions n’est pas sûr : vérifie quelle valeur est la largeur (le long du mur) et laquelle est la profondeur.
                  </span>
                )}
                <button type="button" className="btn btn-small" onClick={() => setForm({ ...form, width: form.depth, depth: form.width })} data-testid="link-swap">
                  Inverser largeur et profondeur
                </button>
              </div>
              {field('price', 'Prix (€)', { inputMode: 'decimal', placeholder: 'Inconnu : laisse vide' })}
              {field('brand', 'Marque')}
              {field('url', 'Lien', { type: 'url' })}
              {photoUrl && (
                <label className="check">
                  <input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} data-testid="link-photo" />
                  Télécharger la photo du produit (une seconde lecture sur le site, après ta validation)
                </label>
              )}
              <label className="check">
                <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} data-testid="link-keep" />
                Garder aussi dans ma bibliothèque, pour tous mes projets
              </label>
              <div className="row">
                <button type="button" className="btn" onClick={() => setOpen(false)}>
                  Annuler
                </button>
                <button type="submit" className="btn btn-primary" disabled={busy} data-testid="link-add">
                  {busy ? 'Téléchargement de la photo…' : 'Ajouter à « Mes produits »'}
                </button>
              </div>
            </form>
          )}
        </dialog>,
        document.body,
      )}
    </>
  )
}

/**
 * Le favori « → Mon Plan 3D », à glisser dans la barre de favoris. React refuse les liens `javascript:` :
 * l'adresse est posée directement sur l'élément ; un clic ici ne fait rien (il sert sur la page d'un produit).
 */
function Bookmarklet() {
  const ref = useRef<HTMLAnchorElement>(null)
  useEffect(() => {
    ref.current?.setAttribute('href', bookmarkletHref(window.location.origin))
  }, [])
  return (
    <a ref={ref} className="btn btn-small bookmarklet" onClick={(e) => e.preventDefault()} draggable data-testid="bookmarklet" title="Glisse-moi dans ta barre de favoris">
      → Mon Plan 3D
    </a>
  )
}
