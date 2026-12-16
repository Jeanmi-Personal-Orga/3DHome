import { describe, expect, it } from 'vitest'
import { addProducts, detectSeparator, MAX_CSV_ROWS, parseCsv, productCsvTemplate, readDate, readProductCsv, type CsvRow } from './productCsv'
import { createEmptyProject, projectSchema } from './schema'

const TODAY = '2026-12-15'
const empty = () => createEmptyProject('p', 'Liste', '2026-12-15T10:00:00.000Z')
const read = (text: string, p = empty()) => {
  const r = readProductCsv(text, p, TODAY)
  if (!r.ok) throw new Error(r.reason)
  return r.rows
}
const errors = (rows: CsvRow[]) => rows.filter((r) => r.status === 'error').map((r) => [r.line, r.status === 'error' ? r.reason : ''])

describe('lecture du format CSV', () => {
  it('sépare les champs, gère les guillemets, les guillemets doublés et les retours à la ligne dans un champ', () => {
    const rows = parseCsv('a;b\r\n"x;1";"dit ""bonjour"""\n"deux\nlignes";z\n\n', ';')
    expect(rows).toEqual([
      { line: 1, cells: ['a', 'b'] },
      { line: 2, cells: ['x;1', 'dit "bonjour"'] },
      { line: 3, cells: ['deux\nlignes', 'z'] },
    ])
  })

  it('reconnaît le séparateur sur la ligne d’en-tête', () => {
    expect(detectSeparator('Nom;Largeur;Prix\n"a,b";1;2')).toBe(';')
    expect(detectSeparator('Nom,Largeur,Prix\n"a;b",1,2')).toBe(',')
  })

  it('lit les dates françaises et ISO, refuse une date qui n’existe pas', () => {
    expect(readDate('03/11/2026')).toBe('2026-11-03')
    expect(readDate('2026-11-03')).toBe('2026-11-03')
    expect(readDate('31/02/2026')).toBeNull()
    expect(readDate('novembre')).toBeNull()
  })
})

describe('import d’une liste de produits', () => {
  it('lit un fichier Excel en français : BOM, point-virgule, virgule décimale, unités', () => {
    const csv =
      '\uFEFFNom;Largeur (cm);Profondeur (cm);Hauteur (m);Prix (€);Date du prix;Type;Lien;Marque;Couleur\r\n' +
      'Canapé d’angle;250;160,5;0,85;1 234,50;03/11/2026;canapé;https://exemple.fr/canape;Marque A;#AABBCC\r\n' +
      'Lampe;30 cm;300 mm;1,6;;;;;;\r\n'
    expect(read(csv)).toEqual([
      {
        line: 2,
        status: 'ok',
        product: {
          name: 'Canapé d’angle',
          category: 'sofa',
          width: 2500,
          depth: 1605,
          height: 850,
          price: 123450,
          priceDate: '2026-11-03',
          url: 'https://exemple.fr/canape',
          imageId: null,
          brand: 'Marque A',
          color: '#aabbcc',
          modelId: null,
        },
      },
      {
        line: 3,
        status: 'ok',
        product: { name: 'Lampe', category: 'other', width: 300, depth: 300, height: 1600, price: null, priceDate: null, url: null, imageId: null, brand: null, color: '#c8c2b8', modelId: null },
      },
    ])
  })

  it('un prix vide reste inconnu, jamais 0 ; un prix sans date est daté du jour', () => {
    const rows = read('Nom,Largeur,Profondeur,Hauteur,Prix\nA,10,10,10,\nB,10,10,10,0\nC,10,10,10,"1234.5 €"\n')
    expect(rows.map((r) => (r.status === 'ok' ? [r.product.price, r.product.priceDate] : r.status))).toEqual([
      [null, null],
      [0, TODAY],
      [123450, TODAY],
    ])
  })

  it('colonnes dans n’importe quel ordre, en-têtes sans accents ni majuscules, colonnes inconnues ignorées', () => {
    const rows = read('HAUTEUR;Remarque;nom;profondeur;largeur\n90;à voir;Commode;45;80\n')
    expect(rows[0]).toMatchObject({ status: 'ok', product: { name: 'Commode', width: 800, depth: 450, height: 900 } })
  })

  it('une ligne fautive est signalée avec son numéro et la raison, sans bloquer les autres', () => {
    const csv = [
      'Nom;Largeur;Profondeur;Hauteur;Prix;Date du prix;Type;Lien;Couleur',
      'Bon;80;40;90;;;;;',
      ';80;40;90;;;;;',
      'Sans largeur;;40;90;;;;;',
      'Largeur fausse;quatre-vingts;40;90;;;;;',
      'Négatif;-80;40;90;;;;;',
      'Prix faux;80;40;90;douze;;;;',
      'Date fausse;80;40;90;10;32/01/2026;;;',
      'Date future;80;40;90;10;16/12/2026;;;',
      'Type inconnu;80;40;90;;;Fusée;;',
      'Lien faux;80;40;90;;;;javascript:alert(1);',
      'Couleur fausse;80;40;90;;;;;rouge',
      'Bon aussi;80;40;90;;;;;',
    ].join('\n')
    const rows = read(csv)
    expect(rows.filter((r) => r.status === 'ok').map((r) => r.line)).toEqual([2, 13])
    expect(errors(rows)).toEqual([
      [3, 'nom manquant'],
      [4, 'largeur manquante'],
      [5, 'largeur illisible : « quatre-vingts »'],
      [6, 'largeur illisible : « -80 »'],
      [7, 'prix illisible : « douze »'],
      [8, 'date du prix illisible : « 32/01/2026 » (JJ/MM/AAAA attendu)'],
      [9, 'date du prix dans le futur : « 16/12/2026 »'],
      [10, 'type inconnu : « Fusée » (laisse vide pour un bloc simple)'],
      [11, 'lien illisible : « javascript:alert(1) »'],
      [12, 'couleur illisible : « rouge » (#rrggbb attendu)'],
    ])
  })

  it('le numéro de ligne suit le fichier, même avec un champ sur deux lignes et des lignes vides', () => {
    const rows = read('Nom;Largeur;Profondeur;Hauteur\n"Table\nronde";120;120;75\n\n;1;1;1\n')
    expect(rows.map((r) => [r.line, r.status])).toEqual([
      [2, 'ok'],
      [5, 'error'],
    ])
  })

  it('un produit déjà présent, dans le projet ou plus haut dans le fichier, n’est pas dupliqué', () => {
    const csv = 'Nom;Largeur;Profondeur;Hauteur;Lien\nLit;160;200;40;https://exemple.fr/lit\nLit;160;200;40;https://exemple.fr/lit\nLit;140;200;40;https://exemple.fr/lit\n'
    const first = read(csv)
    expect(first.map((r) => r.status)).toEqual(['ok', 'duplicate', 'ok'])
    const added = addProducts(
      empty(),
      first.flatMap((r) => (r.status === 'ok' ? [r.product] : [])),
    )
    if (!added.ok) throw new Error(added.reason)
    expect(read(csv, added.project).map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'duplicate'])
  })

  it('refuse un fichier vide, sans colonne obligatoire, sans produit ou trop long', () => {
    const fail = (text: string) => {
      const r = readProductCsv(text, empty(), TODAY)
      return r.ok ? 'ok' : r.reason
    }
    expect(fail('\uFEFF  \r\n')).toBe('Le fichier est vide.')
    expect(fail('Nom;Prix\nA;1\n')).toBe('Colonnes manquantes : Largeur, Profondeur, Hauteur. Télécharge le modèle pour voir les en-têtes attendus.')
    expect(fail('Nom;Largeur;Profondeur;Hauteur\n')).toBe('Le fichier ne contient aucun produit sous la ligne d’en-tête.')
    const long = 'Nom;Largeur;Profondeur;Hauteur\n' + 'A;1;1;1\n'.repeat(MAX_CSV_ROWS + 1)
    expect(fail(long)).toBe(`Le fichier contient ${MAX_CSV_ROWS + 1} produits : ${MAX_CSV_ROWS} au plus par import.`)
  })
})

describe('ajout et modèle', () => {
  it('les fiches ajoutées reçoivent un identifiant et le projet reste valide', () => {
    const p = empty()
    const rows = read('Nom;Largeur;Profondeur;Hauteur\nA;10;10;10\nB;20;20;20\n')
    const r = addProducts(
      p,
      rows.flatMap((x) => (x.status === 'ok' ? [x.product] : [])),
    )
    if (!r.ok) throw new Error(r.reason)
    expect(r.value.productIds).toEqual(['p1', 'p2'])
    expect(projectSchema.safeParse(r.project).success).toBe(true)
    expect(r.project.items).toEqual([])
    expect(addProducts(p, []).ok).toBe(false)
  })

  it('le modèle se relit sans erreur, avec un prix inconnu', () => {
    const t = productCsvTemplate()
    expect(t.startsWith('\uFEFF')).toBe(true)
    expect(t).toContain('\r\n')
    expect(read(t)).toEqual([
      expect.objectContaining({ status: 'ok', product: expect.objectContaining({ category: 'sofa', width: 2100, price: null }) }),
    ])
  })
})
