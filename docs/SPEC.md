# Ce que l'application doit faire

## Objectif

Répondre à une question : **« Si je transforme mon logement comme ça, à quoi ça ressemble et combien ça coûte ? »**

Parcours type : j'importe mon plan, je retrace les murs, je passe en 3D, je casse une cloison, je pose une cuisine et un lit, et je lis le total.

## Fonctions reprises des outils existants

| Fonction | Vue chez | Dans ce projet |
|---|---|---|
| Plan importé en fond et mis à l'échelle | Les deux | Oui, étape 2 |
| Murs, pièces, portes, fenêtres | Les deux | Oui, étapes 1 et 2 |
| Vues 2D et 3D synchronisées | Les deux | Oui, étape 3 |
| Outil de mesure | Kazaplan | Oui, étape 2 |
| Catalogue de meubles | Les deux | Oui, générique et modifiable, étape 5 |
| Produits de vraies marques | Les deux | Oui, par lien ou saisie, étape 7 |
| Couleurs des murs et des sols | Les deux | Oui, étape 5 ; matières (parquet, carrelage…) et coût au m², étape 17 |
| Tracé des murs assisté depuis l'image | — | Oui, en local et avec validation, étape 6 |
| Tableau des surfaces, liste de produits | Kazaplan | Oui, étapes 2 et 4 |
| Captures et impression | Les deux | Oui, version simple, étape 8 |
| Plusieurs étages, escaliers, toiture | Kazaplan | Plus tard |
| Rendu photoréaliste, 360°, vidéo | Les deux | Non |
| Scan Lidar, réalité augmentée, IA | HomeByMe | Non |

**Ce que ce projet ajoute :** casser un mur crée une ligne de travaux, et l'état existant se compare au projet.

## Fonctions détaillées

### 1. Plan 2D

- Importer une image PNG ou JPG en fond, régler son opacité, la verrouiller.
- Mettre à l'échelle : cliquer deux points, saisir la distance réelle.
- Tracer les murs en chaîne, avec accrochage aux extrémités, aux murs et aux angles de 45°.
- Saisir la longueur exacte au clavier pendant le tracé.
- Choisir le mode de tracé : **manuel**, ou **automatique** à partir de l'image de fond mise à l'échelle (accrochage aux traits, puis détection des murs, des portes, des fenêtres et des passages). Les murs et ouvertures détectés sont des propositions : rien n'est ajouté sans validation. L'analyse se fait entièrement en local.
- Régler épaisseur, hauteur et type de chaque mur.
- Poser portes et fenêtres sur un mur ; elles suivent le mur.
- Détecter les pièces fermées, les nommer, afficher leur surface.
- Mesurer une distance libre.

### 2. Vue 3D

- Mise à jour immédiate à chaque modification du plan.
- Vue orbitale (tourner, zoomer, déplacer) et vue intérieure à hauteur d'œil (1,60 m).
- Murs proches de la caméra masquables pour voir l'intérieur.
- Sélectionner un mur ou un meuble en 3D le sélectionne aussi en 2D.
- Revêtements : sol et chaque face de mur, avec une matière (parquet, carrelage, béton ciré, moquette, peinture, faïence, lambris) et une teinte. Motifs dessinés par l'application, sans image extérieure.

### 3. Casser et construire

- Chaque mur est **existant**, **démoli** ou **nouveau**.
- L'action « Casser » passe un mur existant en démoli. Il disparaît de la 3D et reste en pointillés rouges sur le plan.
- « Couper le mur » le divise en deux, pour n'en casser qu'une partie.
- « Restaurer » annule la démolition et retire la ligne de coût associée.
- Les pièces fusionnent et leurs surfaces sont recalculées.
- Deux affichages : **Existant** (avant travaux) et **Projet** (après travaux).

**Structure du mur :** porteur, non porteur ou inconnu. Par défaut : inconnu.

Avertissement pour un mur porteur ou inconnu, avec confirmation obligatoire :

> Ce mur est peut-être porteur. Le casser sans étude peut mettre le bâtiment et ses occupants en danger. Fais vérifier sa structure, et la présence de gaines, d'eau, d'électricité ou d'amiante, par un professionnel avant tout travail. En copropriété, une autorisation peut aussi être nécessaire. Le prix indiqué ici n'inclut pas ces vérifications.

Pour un mur porteur, l'application ne propose aucun prix par défaut : la ligne est créée avec « prix à renseigner ».

### 4. Meubles et équipements

- Catalogue générique rangé par pièce : cuisine, chambre, salon, salle de bain, bureau, rangement.
- Chaque objet a des dimensions modifiables (largeur, profondeur, hauteur) et une forme 3D simple qui s'y adapte.
- **Ensembles** : « Cuisine en ligne », « Chambre double », « Salon », qui posent plusieurs objets d'un coup, ensuite indépendants.
- Glisser, tourner, dupliquer ; accrochage le long des murs.
- Signaler visuellement, sans bloquer, un objet qui chevauche un mur ou un autre objet.

### 5. Produits réels

- Coller le lien d'un produit (IKEA, But, etc.) : l'application tente de lire nom, prix, image et dimensions. La photo n'est téléchargée qu'après validation.
- L'utilisateur vérifie et corrige toujours avant d'ajouter.
- Si la lecture échoue, le même formulaire s'ouvre vide, avec le lien conservé.
- Chaque prix garde sa date. Au-delà de 30 jours, il est signalé « à vérifier » ; un bouton l'actualise, un produit à la fois.
- Dans chaque catégorie du catalogue, des liens « Chercher chez IKEA, But, Leroy Merlin » ouvrent la recherche du site (ou son accueil si l'adresse de recherche n'est pas connue) dans un nouvel onglet du navigateur. L'application ne lit pas ces pages ; l'utilisateur y choisit un produit et l'ajoute ensuite par son lien ou à la main.
- Importer une liste de produits préparée par l'utilisateur (fichier CSV issu d'un tableur), avec aperçu et validation. Ce n'est pas une aspiration de catalogue : les données viennent de l'utilisateur.

### 6. Budget

- Deux sous-totaux séparés, **Mobilier et équipement** et **Travaux**, puis le total.
- Mobilier : lignes générées par les objets posés, regroupées par produit avec quantité.
- Travaux : ligne automatique à chaque démolition, plus des lignes libres.
- Revêtement posé dans le Projet : des travaux au m², surface calculée (sol de la pièce, faces de mur moins les ouvertures), prix à renseigner par défaut.
- Une ligne de travaux est un forfait, ou un prix par m², par mètre ou par unité.
- Prix par défaut de la démolition : **100 € par mur**, modifiable dans les réglages. C'est une valeur choisie par l'utilisateur, pas une estimation du marché.
- Tous les prix sont TTC, sans calcul de TVA.
- Un objet déjà possédé peut être posé et exclu du total.
- Prix manquants : « Total provisoire : 2 prix à renseigner ».
- Export CSV, lisible dans Excel en français.

### 7. Projets

- Créer, ouvrir, dupliquer, renommer, supprimer (avec confirmation).
- Sauvegarde automatique ; annuler et rétablir.
- Exporter et réimporter un projet complet, image comprise.

## Hors périmètre

Reconnaissance du plan par un service en ligne, aspiration de catalogues, comptes, partage, mise en ligne, mobile, calcul de structure, plans de permis de construire.

## Qualité attendue

- Surfaces et totaux exacts sur `fixtures/appartement-test.json`.
- Navigation 3D fluide avec 60 murs et 100 objets sur un ordinateur portable courant.
- Aucun travail perdu si l'onglet se ferme après « Enregistré ».
- Fonctionne sans Internet, sauf l'import de produit.
