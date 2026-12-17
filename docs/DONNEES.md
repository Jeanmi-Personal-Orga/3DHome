# Données, calculs et import

## Conventions

- Longueurs : millimètres entiers. Argent : centimes entiers. Angles : degrés.
- Plan : x vers la droite, y vers le bas, origine en haut à gauche.
- 3D (three.js) : `X = x / 1000`, `Z = y / 1000`, `Y` = hauteur en mètres. Une rotation du plan de `r` degrés devient `-r` autour de Y.
- Identifiants : chaînes uniques, stables.

## Schéma (version 6)

À écrire avec zod dans `src/core/schema.ts` ; les types TypeScript en sont déduits.

```ts
type Project = {
  schemaVersion: 6
  id: string
  name: string
  updatedAt: string            // ISO 8601
  settings: {
    wallHeight: number         // défaut 2500
    displayUnit: 'cm' | 'm'
    demolitionPrice: number    // centimes par mur, défaut 10000
  }
  background: null | {
    imageId: string
    mmPerPixel: number
    x: number; y: number
    opacity: number            // 0 à 1
    locked: boolean
  }
  nodes: { id: string; x: number; y: number }[]
  walls: Wall[]
  openings: Opening[]
  roomLabels: RoomLabel[]
  products: Product[]
  items: Item[]
  works: Work[]
  fittings: Fitting[]           // version 2
  runs: Run[]                   // version 4 : gaines et tuyaux
  mainLevel: { name: string; elevation: number }  // version 3 : le plan ci-dessus est celui du niveau principal
  levels: Level[]               // version 3 : les autres niveaux
}

// Un niveau supplémentaire : les mêmes listes que le plan à la racine. Produits et réglages sont communs.
type Level = {
  id: string                    // « niv1 », « niv2 »… ; « main » est réservé au niveau principal
  name: string
  elevation: number             // mm, hauteur de son sol par rapport à celui du niveau principal ; négative pour un sous-sol
  background: Project['background']
  nodes: Node[]; walls: Wall[]; openings: Opening[]; roomLabels: RoomLabel[]
  items: Item[]; works: Work[]; fittings: Fitting[]; runs: Run[]
}

type Wall = {
  id: string
  a: string; b: string         // identifiants de nœuds
  thickness: number
  height: number
  status: 'existing' | 'demolished' | 'new'
  structure: 'bearing' | 'non-bearing' | 'unknown'
  finishes: {                  // version 6 : revêtement de chaque face, dans chaque vue
    existing: { left: Finish | null; right: Finish | null }
    project: { left: Finish | null; right: Finish | null }  // null : comme l'Existant
  }
}

type Finish = {                // revêtement (version 6)
  kind: 'paint' | 'parquet' | 'tile' | 'concrete' | 'carpet' | 'wood'
  color: string                // #rrggbb
  status: 'existing' | 'new'   // déjà en place ; à poser (travaux, vue Projet seulement)
  unitPrice: number | null     // centimes TTC du m² posé ; null : à renseigner ; toujours null si 'existing'
}

type Opening = {
  id: string
  wallId: string
  kind: 'door' | 'window' | 'passage'
  offset: number               // du nœud a au début de l'ouverture, sur l'axe
  width: number
  height: number
  sill: number                 // hauteur d'allège, 0 pour une porte
  hinge: 'start' | 'end'
  side: 1 | -1
}

type RoomLabel = {             // point d'ancrage dans la pièce
  id: string
  x: number; y: number
  name: string                 // vide : pièce sans nom (étiquette créée pour sa couleur de sol)
  floor: Finish | null         // version 6 ; propre à la vue : changer le sol dans le Projet ne change pas l'Existant
  view: 'existing' | 'project'
}

type Product = {               // fiche, partagée par plusieurs objets
  id: string
  name: string
  category: string             // détermine la forme 3D
  width: number; depth: number; height: number
  price: number | null         // centimes TTC
  priceDate: string | null
  url: string | null
  imageId: string | null
  brand: string | null
  color: string
  modelId: string | null       // version 5 : modèle 3D personnel (GLB) ; null : formes simples
}

type Item = {                  // objet posé
  id: string
  productId: string
  x: number; y: number         // centre
  elevation: number            // hauteur sous l'objet
  rotation: number
  owned: boolean               // déjà possédé : exclu du total
}

type Work = {
  id: string
  label: string
  unit: 'fixed' | 'm2' | 'm' | 'unit'
  quantity: number             // décimal ; 1 pour un forfait
  unitPrice: number | null     // centimes
  wallId: string | null        // rempli si la ligne vient d'une démolition
}

type Fitting = {               // point électrique ou d'eau (version 2)
  id: string                   // « e1 », « e2 »…
  kind: 'socket' | 'socket-special' | 'switch' | 'light' | 'network' | 'water-supply' | 'drain'
  x: number; y: number         // sur la face du mur pour un point mural ; au plafond pour 'light'
  height: number               // hauteur au-dessus du sol
  status: 'existing' | 'new' | 'removed'
  price: number | null         // centimes TTC du travail (création ou dépose) ; null : à renseigner
}

type Run = {                   // tracé : gaine ou tuyau (version 4)
  id: string                   // « c1 », « c2 »…
  kind: 'electric' | 'water-supply' | 'drain'
  points: { x: number; y: number }[]  // sommets sur le plan, au moins deux, en mm
  extra: number                // mm ajoutés à la longueur du plan : montées et descentes dans les murs
  status: 'existing' | 'new' | 'removed'
  unitPrice: number | null     // centimes TTC du mètre de travail (création ou dépose) ; null : à renseigner
}
```

Modifier les dimensions d'un seul objet crée une copie de sa fiche produit. Supprimer un objet garde sa fiche dans « Mes produits », sauf si c'est une simple copie d'une entrée du catalogue (sans prix, lien, marque ni image) que plus aucun objet n'utilise. Les fichiers sont validés à l'ouverture ; un fichier invalide donne un message clair et n'est jamais écrasé.

### Versions et migrations

Un fichier porte sa `schemaVersion`. À l'ouverture, `parseProject` le fait passer de version en version jusqu'à la version actuelle (`migrateProject`), puis le valide. Une migration ajoute seulement ce que la version suivante exige ; elle n'enlève rien et n'invente aucune valeur (aucun prix). Le fichier n'est pas réécrit à la simple lecture ; au premier enregistrement, sa version d'origine reste dans les versions précédentes du projet. Version 6 : la couleur d'un mur (`color`) devient une peinture (`paint`) de cette teinte sur ses deux faces, dans l'Existant (dans le Projet pour un mur `new`) ; la couleur d'un sol (`floorColor`) devient un sol `paint` de cette teinte. Tous deux `existing`, sans prix : aucun coût n'apparaît. Sans couleur, aucun revêtement.
Une version inconnue (plus récente) est refusée.

| De | Vers | Changement |
|---|---|---|
| 1 | 2 | Ajout de `fittings`, vide |
| 2 | 3 | Le plan devient le niveau principal : ajout de `mainLevel` (« Niveau principal », hauteur 0) et de `levels`, vide |
| 3 | 4 | Ajout de `runs`, vide, à la racine et dans chaque niveau |
| 4 | 5 | Ajout de `modelId: null` sur chaque fiche produit |

`fixtures/appartement-test-v1.json` à `-v4.json` gardent l'appartement de test aux formats 1 à 4 pour vérifier les migrations.

### Niveaux

Le plan du **niveau principal** reste à la racine du projet, comme dans les versions précédentes ; chaque autre niveau a le sien dans `levels`. Les identifiants (murs, nœuds, objets, travaux, points) sont propres à chaque niveau : deux niveaux peuvent avoir chacun un mur `w1`. Les produits, le nom et les réglages sont communs à tous les niveaux.

- **Vue d'un niveau.** `levelView(project, levelId)` renvoie un `Project` ordinaire dont la racine porte le plan de ce niveau ; toutes les opérations d'édition s'y appliquent sans changement, puis `mergeLevel` remet le résultat à sa place (le nom, les réglages et les produits sont repris).
- **Fiches communes.** Une opération ne voit que les objets de son niveau ; `mergeLevel` voit tous les niveaux et corrige : une fiche retirée qui sert encore à un objet d'un autre niveau est gardée ; une fiche dont les dimensions ont changé et qui sert sur un autre niveau garde ses dimensions pour lui, et les objets du niveau modifié passent sur une copie. Le nom, le prix, le lien, la couleur et le modèle restent communs à tous les objets identiques, sur tous les niveaux. Pour le niveau principal, la vue est le projet lui-même.
- **Ordre.** Les niveaux sont rangés par hauteur ; deux niveaux ne peuvent pas avoir la même hauteur, ni le même nom (sans tenir compte des majuscules). Un nom vide est refusé.
- **Nouveau niveau.** Vide, nommé « Étage N », posé au-dessus du plus haut : hauteur du plus haut + `settings.wallHeight` + 200 mm de plancher. Ce sont des valeurs de départ, modifiables.
- **Supprimer.** Le niveau principal ne se supprime pas. Supprimer un autre niveau enlève tout son contenu ; c'est annulable.
- **Reprendre les murs du dessous.** Sur un niveau sans murs : copie les nœuds et les murs de l'état existant du niveau juste en dessous (murs `existing` et `demolished`, pas les murs `new`), tous `existing`, sans revêtement ; ni ouvertures, ni pièces, ni meubles, ni travaux.
- **Plan 2D.** Le niveau du dessous peut s'afficher en transparence : les murs de son état Projet, sans interaction.
- **3D.** Le niveau affiché reste à la hauteur 0 ; chaque autre niveau est décalé de `elevation − elevation du niveau affiché`. Les autres niveaux ne réagissent pas aux clics. Ceux au-dessus du niveau affiché sont masqués sauf demande.

### Points électriques et d'eau

| Type | Libellé | Repère | Hauteur par défaut |
|---|---|---|---|
| `socket` | Prise | P | 300 |
| `socket-special` | Prise spécialisée (four, lave-linge…) | PS | 300 |
| `switch` | Interrupteur | I | 1100 |
| `light` | Point lumineux | L | hauteur des murs du projet (plafond) |
| `network` | Prise réseau | R | 300 |
| `water-supply` | Arrivée d'eau | E | 500 |
| `drain` | Évacuation | Év | 400 |

Ces hauteurs sont des valeurs de départ courantes, modifiables ; ce ne sont pas des règles de norme.

- **Pose.** Un point mural s'accroche au mur le plus proche de l'état affiché, si son axe est à moins de 600 mm du clic : le point va sur la face du mur, du côté du clic. Sinon, ou pour un point lumineux, il reste où l'on clique. Alt pendant un déplacement : sans accrochage.
- **Statut.** Posé en vue Projet : `new`. Posé en vue Existant : `existing`. Un point existant se dépose en vue Projet (`removed`) : il reste barré sur le plan et compte dans les travaux ; « Garder » annule la dépose et oublie son prix. « Supprimer » efface le point (erreur de saisie).
- **Vues.** Existant : points `existing` et `removed`. Projet : tous sur le plan, les déposés barrés ; en 3D, la vue Projet n'a plus les déposés.
- **Prix.** Un point existant ne coûte rien. Un point `new` ou `removed` a un prix, `null` au départ. « Même prix pour les autres » le recopie sur les points du même type et du même statut encore sans prix.

## Géométrie

### Graphe de murs

- Deux murs se rejoignent en partageant un nœud. Deux nœuds à moins de 1 mm fusionnent.
- Un mur qui en touche ou en croise un autre le **coupe** : chaque intersection devient un nœud.
- Couper un mur conserve épaisseur, hauteur, statut, structure et revêtements. Ses ouvertures vont sur le bon morceau, avec `offset` recalculé. Refuser une coupe au milieu d'une ouverture.
- Un mur de longueur nulle ou en double est refusé.

### Place d'une ouverture

- Une ouverture tient dans la **partie utilisable** de son mur : de `start` à `end`, en distance depuis le nœud `a`, sur l'axe.
- `start` = longueur, depuis `a`, que recouvrent les autres murs raccordés en `a` ; `end` = longueur du mur moins la même chose côté `b`. On arrondit vers l'intérieur au millimètre.
- Un mur raccordé recouvre la partie où l'une des faces du mur reste dans son emprise (bande de sa demi-épaisseur, du côté où il part). Pour un mur perpendiculaire, c'est sa demi-épaisseur ; en biais, davantage. Un mur dans le prolongement ne recouvre rien. Un mur démoli ne compte pas.
- Exemple (appartement de test) : `w8` fait 4 000 mm ; en `n2`, le mur extérieur de 200 mm recouvre 100 mm ; en `n8`, `w10` de 100 mm recouvre 50 mm. Partie utilisable : 100 à 3 950 mm.
- Après tout changement de géométrie (nœud déplacé, épaisseur changée, mur ajouté), les ouvertures qui dépassent glissent vers l'intérieur en se poussant, sans changer d'ordre. Si elles ne tiennent plus, le changement est refusé.

### Deux états dérivés

- **Existant** : murs `existing` et `demolished`.
- **Projet** : murs `existing` et `new`.

### Contour des murs

Le mur est centré sur l'axe a-b. Aux angles, prolonger les faces jusqu'à leur intersection (onglet) ; limiter cet onglet à 4 fois l'épaisseur pour les angles très aigus, puis finir en biseau.

### Pièces

1. Garder les murs de l'état affiché.
2. Retirer les branches mortes pour la seule recherche des boucles.
3. Parcourir les faces du graphe plan et écarter la face extérieure.
4. Surface d'une pièce = polygone de la face **moins** l'emprise réelle de tous les murs, branches mortes comprises. C'est une surface intérieure au sol, pas l'axe des murs.
5. Le nom vient du `RoomLabel` de la même vue situé dans la pièce. Si plusieurs s'y trouvent après une fusion, prendre le premier du tableau et conserver les autres.

Cette surface n'est pas une surface « loi Carrez » : ne jamais employer ce terme dans l'interface.

### Murs en 3D

Extruder le contour et percer les ouvertures. Le plus simple : découper chaque mur en blocs pleins autour des ouvertures (côtés, allège, linteau). Pas d'opérations booléennes 3D. Libérer les géométries remplacées.

- Repère : `x` du plan → `x`, `y` du plan → `z`, hauteur → `y`, en mètres. Vu d'au-dessus, le haut de l'écran vers `−z`, le plan apparaît tel qu'il est dessiné, sans miroir.
- Les jonctions de trois murs ou plus sont comblées par un bloc à la hauteur du plus haut mur du nœud.
- Une fenêtre reçoit une vitre sur l'axe du mur ; une porte ou un passage reste un vide.
- Chaque face d'un mur a son propre matériau, celui de son revêtement (voir « Revêtements ») ; les bouts du mur, les tableaux des ouvertures et le dessus gardent les couleurs par défaut. Un côté de bouche-trou qui prolonge la face d'un mur prend le revêtement de cette face.

### Revêtements

Module `src/core/finishes.ts` ; motifs dans `src/view3d/finishTextures.ts`.

- **Matières.** Sol : `paint` (« Couleur unie »), `parquet`, `tile` (« Carrelage »), `concrete` (« Béton ciré »), `carpet` (« Moquette »). Mur : `paint` (« Peinture »), `tile` (« Carrelage (faïence) »), `wood` (« Lambris »). Une matière d'une surface est refusée sur l'autre. Chaque matière a une teinte par défaut ; la teinte choisie colore le motif.
- **Motifs.** Dessinés par le code dans un canevas, en gris clairs, avec un tirage pseudo-aléatoire fixe : aucune image chargée. Taille réelle : lames de parquet de 16 cm, carreaux de sol de 60 × 60 cm, faïence de 20 × 20 cm, lames de lambris de 10 cm (verticales) ; béton ciré et moquette sans dessin régulier. Coordonnées de texture en mètres : le long du mur et en hauteur pour une face, `x` et `y` du plan pour un sol, pour que le motif garde sa taille et continue d'un bloc de mur à l'autre.
- **Faces.** `left` est la face du côté de `leftNormal(b − a)`, `right` l'autre. À l'écran, une face est nommée d'après la pièce qu'elle regarde (point à une demi-épaisseur + 5 cm de l'axe, au milieu du mur) : « Côté Séjour », « Côté pièce sans nom », ou sans pièce « Côté haut / bas / gauche / droit du plan ».
- **Vues.** Existant : `finishes.existing`, étiquettes `view: 'existing'`. Projet : le revêtement du Projet, sinon celui de l'Existant (face de mur : `project[side] ?? existing[side]` ; sol : celui de l'étiquette Projet de la pièce, sinon celui d'une étiquette Existant située dans la pièce). Dans l'Existant, tout revêtement est `existing`, sans prix. Décrire les revêtements de l'Existant reste possible quand la vue Existant est en lecture seule (sa géométrie seule est figée).
- **Choisir un revêtement dans le Projet** le met « à poser » (`new`), prix inconnu ; décocher « À poser (travaux) » le dit déjà en place (`existing`, prix effacé).
- **Murs de la pièce.** Les faces dont le point d'échantillon est dans la pièce ; un choix les change toutes en une seule opération annulable.
- **Surface d'une face** (mm²) : longueur de ses segments sur le contour réel (angles compris, plus les côtés de bouche-trou qui la prolongent, sauf ceux collés au bout d'un autre mur) × hauteur du mur, moins largeur × hauteur de chaque ouverture du mur (hauteur limitée à celle du mur). Exemple, Séjour du fichier de test : face de `w1` = 4 850 × 2 500 − 1 800 × 1 250 = 9 875 000 mm² ; tour du Séjour = 21 700 × 2 500 − 7 268 400 = 46 981 600 mm². Surface d'un sol : celle de la pièce.

### Tracés (gaines et tuyaux)

| Type | Libellé | Repère | Trait sur le plan |
|---|---|---|---|
| `electric` | Gaine électrique | G | tirets fins |
| `water-supply` | Alimentation d'eau | A | trait plein |
| `drain` | Évacuation (tuyau) | Ev | trait épais, tirets et points |

Le type se lit sans la couleur : trait propre et repère écrit avec la longueur (« G 4,40 m »). Couleur selon le statut, comme les murs et les points.

- **Tracé.** Point par point. Chaque sommet s'accroche, dans cet ordre, à un point électrique ou d'eau affiché, puis au sommet d'un autre tracé (à la distance d'accrochage de l'écran), sinon à une direction multiple de 45° depuis le sommet précédent (à 7° près, le point est projeté sur cette direction), sinon il reste où l'on clique. Alt : sans accrochage. Les sommets sont arrondis au mm ; deux sommets consécutifs confondus n'en font qu'un ; un tracé a au moins deux sommets distincts.
- **Longueur.** `runLength = arrondi(somme des segments + extra)`, en mm. Le tracé est à plat sur le plan : les montées et descentes dans les murs (vers une prise, un interrupteur, le plafond) se saisissent dans `extra`.
- **3D.** Rien n'est stocké : `runPath3d` dérive le chemin. Le tracé est à plat à `runHeight` (gaine à `wallHeight − 50`, alimentation à 150, évacuation à 100 mm du sol) ; chaque extrémité posée (à 1 mm près) sur un point non déposé reçoit une verticale jusqu'à la hauteur de ce point. La somme de ces verticales (`drops`) peut être reprise dans `extra` (« Compter les verticales ») ; elle ne l'est jamais sans action de l'utilisateur. Tubes de 30 mm (60 mm pour l'évacuation), plus gros que nature pour rester visibles. Vue Projet : sans les tracés déposés ; vue Existant : sans les tracés à créer.
- **Statut, vues, prix.** Comme les points : `new` en vue Projet, `existing` en vue Existant, `removed` après « Déposer » ; « Garder » oublie le prix de dépose. Un tracé existant ne coûte rien. « Même prix pour les autres » recopie le prix au mètre sur les tracés du même type et du même statut encore sans prix.

## Coûts

```
mobilier = somme des prix des objets non possédés
travaux  = somme de arrondi(quantity × unitPrice) + somme des prix des points à créer ou à déposer
         + somme, par groupe de tracés, de arrondi(longueur totale en mm × prix du mètre / 1000)
         + somme, par ligne de revêtement, de arrondi(surface en mm² × prix du m² / 1 000 000)
total    = mobilier + travaux
```

- Arrondi au centime par ligne, puis addition d'entiers.
- Un prix `null` n'entre pas dans la somme et augmente `missingCount`. Un objet possédé n'y compte jamais.
- `computeBudget(project)` renvoie `{ furniture, works, total, missingCount, lines }`.
- Mobilier : une ligne par produit, avec le nombre de ses objets non possédés. `missingCount` compte les **lignes** sans prix : un produit sans prix posé deux fois est un seul prix à renseigner.
- Points électriques et d'eau : des lignes de travaux, une par type, statut et prix (« Prises à créer × 3 »). Une ligne sans prix compte pour un prix à renseigner.
- Tracés : des lignes de travaux, une par type, statut et prix au mètre, avec la longueur totale (« Gaines électriques à créer · 6,70 m »). Le montant est arrondi au centime une fois par ligne : 4 333 mm à 12,50 €/m = 54,1625 € → 54,16 €. Dans le CSV, la quantité est en mètres, unité « m ».
- Revêtements à poser (vue Projet, `status: 'new'`) : des lignes de travaux. Un sol par ligne (« Sol Séjour : parquet · 29,10 m² ») ; les faces de mur regroupées par pièce regardée, matière et prix (« Murs Séjour : peinture · 46,98 m² », « Murs extérieurs : … » sans pièce). Le montant est arrondi une fois par ligne : 29,1 m² à 45,99 €/m² = 1 338,309 € → 1 338,31 €. Dans le CSV, la quantité est en m² à deux décimales, unité « m² ». Un revêtement déjà en place ne coûte rien.
- Export CSV pour Excel en français : UTF-8 avec BOM, séparateur `;`, virgule décimale sans séparateur de milliers, fins de ligne CRLF. Colonnes : Catégorie, Libellé, Quantité, Unité, Prix unitaire (€), Montant (€), Remarque ; puis les deux sous-totaux et le total.
- **Plusieurs niveaux.** Chaque niveau a son budget (`computeBudget` de sa vue) ; `computeProjectBudget(project)` renvoie ces budgets et leurs sommes (mobilier, travaux, total, `missingCount`). Un produit posé sur deux niveaux compte sur chacun. La barre d'état, l'impression, les variantes et l'export CSV comptent tous les niveaux. Avec un seul niveau, le CSV est celui décrit ci-dessus ; avec plusieurs, une colonne « Niveau » s'ajoute en tête, suivie d'un sous-total par niveau avant les sous-totaux et le total du logement.

### Démolition

`demolishWall(wallId)` en une seule action annulable :

- le statut passe à `demolished` ;
- une ligne `Work` est créée : forfait, quantité 1, liée au mur ;
- prix : `settings.demolitionPrice`, ou `null` si le mur est porteur.

Une seule ligne par mur démoli ; elle reste un forfait d'une unité, seul son prix se modifie, et elle ne se supprime qu'en restaurant le mur. `restoreWall` remet `existing` et supprime la ligne. Un mur structure « inconnue » reçoit le prix par défaut, avec l'avertissement. Un mur tracé en vue Projet a le statut `new`. Démolir un mur `new` n'a pas de sens : proposer de le supprimer. Couper un mur déjà démoli est refusé ; il faut d'abord le restaurer.

## Serveur local

Écoute sur `127.0.0.1` uniquement. Refuse toute requête dont l'en-tête `Host` ou `Origin` n'est pas local.

| Route | Rôle |
|---|---|
| `GET /api/projects` | Liste |
| `GET`, `PUT`, `DELETE /api/projects/:id` | Lire, enregistrer, supprimer |
| `GET /api/projects/:id/export` | Télécharger le projet complet, images comprises |
| `POST /api/projects/import` | Réimporter un fichier exporté |
| `POST /api/projects/:id/duplicate` | Dupliquer un projet |
| `GET /api/projects/:id/versions`, `POST /api/projects/:id/restore` | Versions précédentes, restauration |
| `POST /api/images`, `GET /api/images/:id` | Images (PNG, JPG, WebP, 20 Mo maximum) |
| `POST /api/models`, `GET /api/models/:id` | Modèles 3D personnels (GLB autonome, 50 Mo maximum), dans `data/models/` |
| `POST /api/products/preview` | Lire une page produit |
| `POST /api/products/image` | Télécharger la photo d'un produit, après validation |
| `GET`, `PUT /api/library` | Lire, enregistrer la bibliothèque de produits |
| `GET`, `PUT /api/import-sites` | Lire, modifier la liste des sites lus par l'import |

- Un projet = `data/projects/<id>.json`. Valider le format des identifiants pour empêcher de sortir du dossier.
- Écrire dans un fichier temporaire puis le renommer ; conserver les 5 versions précédentes.
- Sauvegarde automatique une seconde après la dernière modification. Afficher « Enregistré » seulement après la réponse du serveur.
- Versions précédentes dans `data/projects/.versions/<id>/<date>.json`. Restaurer une version la remet en place : le fichier actuel, s'il est lisible, devient une version précédente ; s'il est abîmé, il est gardé sous `<date>.abime` (jamais supprimé). Seule une version lisible, du même projet, peut être restaurée.

## Lecture des murs sur l'image

Calcul local, dans le navigateur (`src/core/detect.ts`), en pixels de l'image puis converti en mm selon sa mise à l'échelle :

1. pixels sombres ; épaisseur des murs = longueur de traversée sombre la plus fréquente (au moins 3 px) ;
2. ouverture morphologique : les traits plus fins qu'un quart d'épaisseur (meubles, textes, arcs, cotes) disparaissent ;
3. murs droits : bandes horizontales et verticales, réunies par-dessus les interruptions ; une bande dont les deux bouts glissent dans le même sens d'une ligne à l'autre est un mur en biais, laissée à l'étape 4 ;
4. murs en biais : le masque épais, moins les bandes droites, en morceaux connexes. Un morceau allongé, de l'épaisseur d'un mur, à au moins 8° des axes, donne une ligne ; son axe est la droite qui passe au milieu des tranches pleines (les bouts coupés en biseau sont ignorés), recalculée avec les morceaux posés sur elle. Épaisseur : nombre moyen de pixels par tranche de 4 px, sur les tranches pleines ;
5. les interruptions d'au moins deux épaisseurs sont des ouvertures (porte si un arc part d'un bord, fenêtre si des traits fins la traversent, passage sinon), sur les murs droits comme en biais ;
6. chaque extrémité est raccordée à l'intersection des axes du mur qu'elle touche (tolérance plus large quand un des deux est en biais : il s'arrête plus loin de l'axe rejoint).

Une bande est décrite dans son repère : `h` (le long = x), `v` (le long = y) ou `d` avec un `angle`. Un plan sans mur en biais donne exactement les mêmes propositions qu'avant l'étape 12.

## Modèles 3D personnels

Une fiche produit peut porter un modèle 3D choisi par l'utilisateur (`modelId`), partagé par tous ses objets.

- **Vérification à l'envoi** (`checkGlb`, `src/core/glb.ts`), par le serveur, avant tout enregistrement : en-tête GLB 2 (« glTF », version 2, longueur exacte), premier bloc JSON lisible avec `asset.version` 2.x ; aucun `buffers[].uri` ni `images[].uri` hors `data:` (rien à charger d'ailleurs : ni fichier voisin, ni adresse web) ; aucune extension qui exige un décodeur à part (`KHR_draco_mesh_compression`, `EXT_meshopt_compression`, `KHR_meshopt_compression`, `KHR_texture_basisu`) ; 50 Mo au plus. Un refus donne un message en français et n'écrit rien.
- **3D.** Lu une fois par identifiant avec le lecteur GLB de three (`three/addons`, sans dépendance nouvelle). Boîte englobante du modèle → échelle unique `min(largeur/bx, hauteur/by, profondeur/bz)` (axes du modèle : x = largeur, y = hauteur, z = profondeur ; une dimension nulle est ignorée), centré sur l'objet en largeur et profondeur, le bas posé à la hauteur de pose, tourné avec l'objet. Pas de déformation : un modèle d'autres proportions laisse du vide dans une direction.
- **Illisible** (fichier absent, abîmé, vide) : les formes simples restent affichées et les propriétés de l'objet le disent.
- Le plan 2D, les chevauchements et le budget ne dépendent que des dimensions de la fiche, jamais du modèle.

## Noms des pièces lus sur l'image

Analyse locale, dans le navigateur, sans rien enregistrer tant que l'utilisateur n'a pas validé.

- **Lecture.** `tesseract.js` (moteur LSTM, données `fra` « best_int »), servi par l'application sous `/ocr/` : `worker.min.js`, les trois variantes du moteur (`tesseract-core-*-lstm.wasm.js`, choisie selon le navigateur) et `fra.traineddata.gz`. Copiés depuis `node_modules` à la compilation (greffon de `vite.config.ts`) ; aucune adresse extérieure, aucun cache du navigateur (`cacheMethod: 'none'`).
- **Pièce par pièce** (`roomRects`) : pour chaque pièce de la vue affichée, le rectangle de son contour en pixels de l'image (`(x − bg.x) / mmPerPixel`), réduit de la demi-épaisseur du mur le plus épais + 2 px, limité à l'image ; une zone de moins de 12 px de côté est ignorée. Chaque zone est lue à part (découpage de page automatique) : les murs et le reste du dessin ne gênent pas. Une même image avec les mêmes zones n'est lue qu'une fois par visite.
- **Reconnaissance** (`matchRoomName`) : texte mis en forme (minuscules, sans accents ni ponctuation, nombres décimaux d'un seul tenant) ; le plus long groupe de 1 à 3 mots qui donne un nom de `ROOM_NAMES` ou une abréviation connue (SdB, SdE, WC, Séj., Ch., Cuis., Dgt…) ; à une erreur près pour un mot de 5 lettres ou plus, deux pour 9 ou plus (une inversion de deux lettres voisines compte pour une erreur) ; un numéro de 1 ou 2 chiffres qui suit (ou collé : « CH2 ») est gardé. Surfaces, cotes et textes inconnus ne donnent rien.
- **Propositions** (`proposeRoomNames`) : les mots d'une même ligne lus dans une même pièce (milieu du mot dans son contour), de confiance ≥ 45, forment un texte ; le texte le plus sûr l'emporte. Une pièce qui porte déjà le nom lu n'est pas proposée. Le nom s'écrit au point habituel de l'étiquette de la pièce.
- **Appliquer** (`applyRoomNames`) : `setRoomName` pour chaque pièce cochée, en une seule opération (un seul `Ctrl+Z`), dans les deux vues.

## Export d'un projet

Un seul fichier JSON (`<nom>.monplan3d.json`) : `{ format: "mon-plan-3d", version: 1, exportedAt, project, images: [{ id, data }], models: [{ id, data }] }`, `data` en base64. Toutes les images utilisées (fond de plan de chaque niveau, photos des produits) et tous les modèles 3D des fiches produits y sont ; s'il en manque un, l'export est refusé plutôt qu'incomplet (`src/core/projectFile.ts`). Un fichier exporté avant l'étape 15, sans `models`, reste lisible. Import et export ont la même limite, 500 Mo : un projet plus lourd n'est pas exporté (message), plutôt que de donner une sauvegarde impossible à réimporter.

À l'import : le format, le projet (mêmes règles qu'un enregistrement) et la présence de chaque image sont vérifiés ; chaque image est relue (PNG, JPG ou WebP), chaque modèle revérifié comme à l'envoi. Une image garde son identifiant s'il est libre ou s'il désigne déjà la même image, sinon elle en reçoit un nouveau et le projet est mis à jour. Le projet garde son identifiant s'il est libre ; sinon il est rangé à côté, sous un nouvel identifiant et le nom « … (importé) ». Ainsi, un projet exporté puis réimporté ailleurs est identique, image comprise.

## Import d'un produit

1. L'utilisateur colle un lien et clique « Lire la page ».
2. Vérifier : `https`, domaine présent dans une liste modifiable (au départ `ikea.com`, `but.fr`, `leroymerlin.fr`, `conforama.fr`), adresse publique. Revérifier à chaque redirection.
3. Télécharger **cette seule page** : 10 s maximum, 5 Mo maximum, sans exécuter son JavaScript.
4. Lire, dans l'ordre : les données structurées `application/ld+json` de type `Product`, puis les balises Open Graph, puis les dimensions dans le texte.
5. Renvoyer chaque champ avec sa provenance, ou `null`. Ne jamais deviner.
6. Afficher le formulaire prérempli. Rien n'est enregistré sans validation.

Dimensions : accepter cm, mm et m, virgule décimale, et « L × P × H ». Si l'ordre est ambigu, laisser l'utilisateur attribuer les valeurs. Attention aux dimensions du colis.

**Réalisation** (`server/pageFetch.ts`, `server/productPage.ts`, `src/core/productImport.ts`) :

- Liste des sites dans `data/import-sites.json`, modifiable dans la fenêtre d'import ; un sous-domaine est accepté (`www.ikea.com` pour `ikea.com`). Une adresse IP, un port autre que 443, un lien avec identifiants sont refusés.
- L'adresse IP est contrôlée par la connexion elle-même (adresse publique uniquement : ni locale, ni privée, ni réservée). Jusqu'à 5 redirections, chacune contrôlée comme le lien de départ.
- L'application s'identifie honnêtement (`MonPlan3D/1.0`), sans se faire passer pour un navigateur ; sans cookies ; une seule requête, jamais réessayée.
- Refus : 401, 403, 429, 503, page vide ou page anti-robot (CAPTCHA). Message : « Ce site ne permet pas la lecture automatique. Ouvre la page du produit dans ton navigateur et clique sur le favori « → Mon Plan 3D », ou saisis le produit toi-même. »
- Prix : `offers.price` (ou `lowPrice`) en euros ; un prix réservé aux membres (`priceSpecification`) est ignoré ; un prix nul ou illisible reste `null`.
- Dimensions : celles des données structurées ; sinon celles du texte, hors passages d'emballage. Ambiguës quand la page donne « L × P × H » sans étiquettes, « Longueur », ou une largeur plus petite que la profondeur : le formulaire le dit et propose d'inverser largeur et profondeur.
- Photo : décision du 15/12/2026, l'utilisateur la veut. La lecture ne télécharge que la page ; la photo repérée n'est téléchargée qu'**après validation** du formulaire (case cochée par défaut), en une seconde requête soumise aux mêmes contrôles (https, site de la liste, adresse publique, redirections revérifiées, 10 s, 10 Mo au plus). Elle est vérifiée et enregistrée comme les autres images (`imageId`), puis affichée depuis le serveur local, jamais depuis le site. Un échec n'empêche pas l'ajout du produit.
- Un prix daté de plus de 30 jours est signalé « à vérifier » (propriétés de l'objet, budget). « Actualiser le prix » relit la page de ce seul produit et note le prix du jour (`refreshPrice`), même inchangé ; un refus ne change rien.
- Les tests de parcours lisent les pages de `fixtures/pages/` (variable `PRODUCT_PAGES_DIR`) : aucun vrai site n'est contacté.

**Constat du 15/12/2026 (début de l'étape 7)** :

- **IKEA** (`ikea.com/fr/fr/p/…`) : la page produit répond à une lecture simple. Son `robots.txt` interdit aux robots les pages de recherche (`*/search/?q=*`), pas les pages produit. Elle contient des données `application/ld+json` de type `Product` : `name`, `brand`, `image`, `url`, `width`, `depth`, `height` en texte (« 100 cm »), et `offers.price` (prix normal). Attention :
  - `offers.priceSpecification` peut porter un prix réservé aux membres (IKEA Family) : ne pas le prendre, garder `offers.price` ;
  - `width`/`depth` suivent la page (« Longueur 235 cm » est donnée en `depth`) : afficher les trois valeurs et laisser l'utilisateur les attribuer ;
  - la rubrique « Emballage » donne aussi des dimensions de colis : ne jamais les lire comme dimensions du meuble ;
  - Open Graph donne titre et image, pas de prix.
  Les conditions générales de vente en ligne ne disent rien de la lecture automatique ; aucune page de conditions d'utilisation du site n'a été trouvée.
- **But** et **Leroy Merlin** : la page d'accueil refuse la lecture automatique (403). L'import par lien y aboutira au formulaire manuel avec le lien conservé. Ne pas tenter de contourner.

En cas de refus (403, CAPTCHA, page vide), message simple et formulaire manuel. Ne pas tenter de contourner.

Les tests utilisent des pages HTML fictives dans `fixtures/`, jamais les vrais sites.

### Import depuis le navigateur (favori « → Mon Plan 3D »)

Ajout de l'étape 18. Constat du 17/12/2026 : Conforama et But refusent toute lecture automatique (403 Cloudflare, `robots.txt` compris), Leroy Merlin aussi (403 sur ses pages, `robots.txt` lisible) ; un navigateur piloté par un programme, caché ou visible, est refusé de même. Ces refus ne sont pas contournés. À la place, c'est le navigateur de l'utilisateur qui envoie la page qu'il regarde.

- **Favori.** `bookmarkletHref(origin)` (`src/core/pageCapture.ts`) : un lien `javascript:` à glisser dans la barre de favoris, proposé dans « Ajouter depuis un lien ». Cliqué sur la page d'un produit, il fabrique une page HTML minimale : titre, blocs `application/ld+json` (200 000 caractères au plus chacun), balises `meta`, puis chaque morceau de texte de la page dans un paragraphe, y compris le texte replié (onglets fermés), sans celui des `script`, `style`, `noscript`, `template` et `svg` (100 000 caractères au plus). Il ouvre l'application dans un nouvel onglet à `#/recevoir/<données>` (`{ v: 1, url, html }` en JSON, encodé). Le fragment n'est envoyé à aucun serveur.
- **Réception.** L'application relit le fragment (`readReceived` : version 1, lien `http(s)` sans identifiants, 1 500 000 caractères au plus), le garde dans l'onglet (`sessionStorage`) et remplace aussitôt l'adresse par celle du dernier projet ouvert (retenu par le navigateur), sinon par l'accueil, qui invite à ouvrir un projet. La fenêtre « Ajouter depuis un lien » s'ouvre alors une seule fois avec ce produit.
- **Lecture.** `POST /api/products/parse { url, html }` : la page reçue est lue par `extractProduct`, comme une page lue par lien (mêmes sources, mêmes provenances). Aucune requête vers le site ; la liste des sites ne s'applique pas. La réponse est toujours un `PreviewResult`. La photo reste téléchargée par le serveur après validation, avec les contrôles habituels (site de la liste) ; si le site la refuse, le produit est ajouté sans photo, avec un message.

## Bibliothèque de produits

Produits gardés par l'utilisateur pour **tous** ses projets, dans `data/library.json` (hors des projets) :

```ts
type Library = { version: 2; products: Product[] }   // identifiants « l1 », « l2 »…
```

Version 1 → 2 (étape 15) : chaque fiche reçoit `modelId: null`. La bibliothèque garde le modèle 3D d'une fiche ; poser le produit le recopie avec elle, et ne réutilise une fiche du projet que si elle a le même modèle. Garder une fiche avec modèle dont le double (même nom, dimensions, lien) est déjà dans la bibliothèque sans ce modèle lui donne ce modèle, sans doublon.

- La bibliothèque n'est **pas** une source du projet : poser un de ses produits **copie** sa fiche dans `project.products` (réutilisée si une fiche identique, prix compris, y est déjà). Le projet reste complet à lui seul ; retirer un produit de la bibliothèque ne change aucun projet.
- Même produit : même nom, mêmes dimensions, même lien. Un produit déjà présent n'est pas ajouté une seconde fois.
- Hors de l'historique du projet : chaque ajout ou retrait est enregistré tout de suite. L'écriture est atomique ; la version précédente est gardée dans `library.previous.json`. Un fichier abîmé est signalé et jamais écrasé.
- On y ajoute un produit depuis les propriétés d'un objet (« Garder dans ma bibliothèque ») ou à l'import d'une liste CSV (case cochée par défaut). Un prix inconnu reste `null`.

## Catalogue générique

Chaque entrée a une clé unique (`key`) et une catégorie (`category`) qui donne la forme 3D. Plusieurs tailles d'un même meuble partagent la catégorie (« Meuble bas 40 cm », clé `base-cabinet-40`, catégorie `base-cabinet`). Les entrées d'origine ont pour clé leur catégorie. Aucune entrée n'a de prix. Pièces : cuisine, chambre, salon, salle de bain, entrée, bureau, rangement.

## Import d'une liste de produits (CSV)

L'utilisateur choisit un fichier CSV qu'il a préparé lui-même (tableur). Le fichier est lu dans le navigateur : aucun lien n'est ouvert, aucune sortie réseau. Les produits rejoignent « Mes produits » ; ils ne sont pas posés sur le plan.

- Encodage UTF-8, avec ou sans BOM. Séparateur `;` (Excel en français) ou `,`, détecté sur la ligne d'en-tête. Guillemets doubles pour un champ qui contient le séparateur.
- Première ligne : en-têtes, dans n'importe quel ordre, sans tenir compte des majuscules ni des accents. Les colonnes inconnues sont ignorées.

| Colonne | Obligatoire | Contenu |
|---|---|---|
| `Nom` | oui | texte non vide |
| `Largeur`, `Profondeur`, `Hauteur` | oui | nombre positif, virgule ou point ; en cm, ou dans l'unité indiquée dans l'en-tête (`Largeur (m)`) ou après la valeur (`80 cm`, `0,8 m`, `800 mm`) |
| `Prix` | non | euros, `1 234,50` ou `1234.50 €` ; **vide = prix inconnu (`null`), jamais 0** |
| `Date du prix` | non | `JJ/MM/AAAA` ou `AAAA-MM-JJ`, pas dans le futur ; sans date, un prix est daté du jour de l'import |
| `Type` | non | nom d'un objet du catalogue (`Canapé`, `Lit 140 cm`…), sa clé (`bed-140`) ou sa catégorie (`sofa`) : il donne la forme 3D et la couleur par défaut ; sinon `other` (un bloc) |
| `Lien` | non | adresse `http` ou `https` ; jamais ouverte par l'import |
| `Marque` | non | texte |
| `Couleur` | non | `#rrggbb` |

- Chaque ligne est vérifiée seule. Une ligne fautive est signalée avec son numéro et la raison, et n'empêche pas les autres.
- Un produit identique à un produit du projet (même nom, mêmes dimensions, même lien) n'est pas ajouté une seconde fois.
- Aperçu obligatoire : rien n'est ajouté avant que l'utilisateur valide. L'ajout est une seule opération (un seul `Ctrl+Z`).
- Au plus 1 000 lignes par fichier.

## Appartement de test

`fixtures/appartement-test.json` : intérieur de 8,00 × 6,00 m, murs extérieurs de 200 mm, cloisons de 100 mm. Les prix sont fictifs.

| Vérification | Attendu |
|---|---|
| Séjour | 29,1000 m² |
| Chambre | 11,7425 m² |
| Salle de bain | 6,2525 m² |
| Total des pièces | 47,0950 m² |
| Mobilier | 849,00 € |
| Travaux | 480,00 € |
| Total | 1 329,00 €, provisoire, 1 prix manquant |

Après démolition du mur `w8` (non porteur), en vue Projet :

| Vérification | Attendu |
|---|---|
| Nombre de pièces | 2 |
| Séjour agrandi | 41,2275 m² |
| Salle de bain | 6,2525 m² |
| Travaux | 580,00 € |
| Total | 1 429,00 €, provisoire, 1 prix manquant |

En vue Existant, les trois pièces d'origine restent inchangées. Après `restoreWall`, toutes les valeurs reviennent au premier tableau.
