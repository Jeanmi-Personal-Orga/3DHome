/**
 * Import d'une liste de produits (CSV préparé par l'utilisateur) : aperçu, puis ajout en une seule opération.
 * Le fichier est lu dans le navigateur ; aucun lien n'est ouvert.
 */
import { useEffect, useRef, useState } from 'react'
import { formatMoney } from '../core/format'
import { addProducts, productCsvTemplate, readProductCsv, type CsvRow } from '../core/productCsv'
import type { Project } from '../core/schema'
import { useEditorStore } from '../store/editorStore'
import { useProjectStore } from '../store/projectStore'
import { useLibraryStore } from '../store/libraryStore'
import { ProductLink } from './ProductLink'

const cm = (mm: number) => String(Math.round(mm) / 10).replace('.', ',')
const today = () => {
  const d = new Date()
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export function ProductImport({ project }: { project: Project }) {
  const [preview, setPreview] = useState<{ file: string; rows: CsvRow[] } | null>(null)
  const [keep, setKeep] = useState(true)
  const input = useRef<HTMLInputElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const { notify } = useEditorStore.getState()

  useEffect(() => {
    const d = dialog.current
    if (!d) return
    if (preview && !d.open) d.showModal()
    if (!preview && d.open) d.close()
  }, [preview])

  const open = async (file: File) => {
    const r = readProductCsv(await file.text(), project, today())
    if (!r.ok) return notify(`Import impossible : ${r.reason}`)
    setPreview({ file: file.name, rows: r.rows })
  }

  const template = () => {
    const blob = new Blob([productCsvTemplate()], { type: 'text/csv;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = 'modele-produits.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  const valid = preview?.rows.flatMap((r) => (r.status === 'ok' ? [r] : [])) ?? []
  const duplicates = preview?.rows.filter((r) => r.status === 'duplicate') ?? []
  const errors = preview?.rows.flatMap((r) => (r.status === 'error' ? [r] : [])) ?? []
  const unknownPrice = valid.filter((r) => r.product.price === null).length

  const confirm = async () => {
    const drafts = valid.map((x) => x.product)
    const r = useProjectStore.getState().apply((p) => addProducts(p, drafts), { anyView: true })
    setPreview(null)
    if (!r.ok) return notify(r.reason)
    const s = valid.length > 1 ? 's' : ''
    let text = `${valid.length} produit${s} ajouté${s} à « Mes produits ». Un seul Ctrl+Z les retire.`
    if (keep) {
      // La bibliothèque reçoit aussi les produits déjà présents dans le projet (lignes ignorées comme doublons).
      const all = preview!.rows.flatMap((x) => (x.status === 'error' ? [] : [x.product]))
      const k = await useLibraryStore.getState().add(all)
      if (k?.added) text += ` ${k.added} gardé${k.added > 1 ? 's' : ''} dans ta bibliothèque.`
    }
    notify(text)
  }

  return (
    <div className="product-import">
      <div className="row">
        <ProductLink />
        <button type="button" className="btn btn-small" onClick={() => input.current?.click()} data-testid="csv-import">
          Importer une liste (CSV)
        </button>
        <button type="button" className="btn btn-small btn-link" onClick={template} data-testid="csv-template">
          Modèle à remplir
        </button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".csv,text/csv"
        hidden
        data-testid="csv-file"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void open(f)
        }}
      />

      <dialog
        ref={dialog}
        className="dialog csv-dialog"
        aria-labelledby="csv-title"
        onCancel={(e) => {
          e.preventDefault()
          setPreview(null)
        }}
        data-testid="csv-preview"
      >
        {preview && (
          <>
            <h2 id="csv-title">Importer « {preview.file} »</h2>
            <p className="dialog-meta" data-testid="csv-summary">
              {valid.length} produit{valid.length > 1 ? 's' : ''} à ajouter
              {duplicates.length > 0 && ` · ${duplicates.length} déjà présent${duplicates.length > 1 ? 's' : ''}, ignoré${duplicates.length > 1 ? 's' : ''}`}
              {errors.length > 0 && ` · ${errors.length} ligne${errors.length > 1 ? 's' : ''} à corriger`}
            </p>
            {errors.length > 0 && (
              <div className="callout warning-box" data-testid="csv-errors">
                <p>Ces lignes ne seront pas ajoutées. Corrige-les dans ton tableur, puis importe à nouveau le fichier : les produits déjà ajoutés ne seront pas dupliqués.</p>
                <ul>
                  {errors.map((r) => (
                    <li key={r.line}>
                      Ligne {r.line} : {r.reason}
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {valid.length > 0 && (
              <div className="csv-table-wrap">
                <table className="csv-table" data-testid="csv-rows">
                  <thead>
                    <tr>
                      <th>Ligne</th>
                      <th>Nom</th>
                      <th>L × P × H (cm)</th>
                      <th>Prix</th>
                    </tr>
                  </thead>
                  <tbody>
                    {valid.map(({ line, product: pr }) => (
                      <tr key={line}>
                        <td>{line}</td>
                        <td>{pr.name}</td>
                        <td>
                          {cm(pr.width)} × {cm(pr.depth)} × {cm(pr.height)}
                        </td>
                        <td className={pr.price === null ? 'missing' : undefined}>{pr.price === null ? 'à renseigner' : formatMoney(pr.price)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {unknownPrice > 0 && (
              <p className="dialog-meta">
                {unknownPrice} prix inconnu{unknownPrice > 1 ? 's' : ''} : le budget les signalera comme à renseigner.
              </p>
            )}
            <label className="check">
              <input type="checkbox" checked={keep} onChange={(e) => setKeep(e.target.checked)} data-testid="csv-keep" />
              Ajouter aussi à ma bibliothèque, pour tous mes projets
            </label>
            <div className="row">
              <button type="button" className="btn" onClick={() => setPreview(null)} autoFocus>
                Annuler
              </button>
              <button type="button" className="btn btn-primary" disabled={valid.length === 0} onClick={() => void confirm()} data-testid="csv-confirm">
                Ajouter {valid.length} produit{valid.length > 1 ? 's' : ''}
              </button>
            </div>
          </>
        )}
      </dialog>
    </div>
  )
}
