# Interface

Application de bureau, largeur minimale 1200 px. Le plan occupe le plus de place possible. Style sobre, propre à ce projet.

## Écran d'accueil

Liste des projets (nom, date, surface, total), bouton « Nouveau projet », bouton « Importer un projet ». S'il n'y a aucun projet, proposer aussi « Ouvrir l'appartement d'exemple ».

Sur chaque projet : Ouvrir, Dupliquer (« … (copie) »), Exporter (un fichier `.monplan3d.json`, images comprises), Supprimer (avec confirmation). « Importer un projet » relit un tel fichier ; si le projet existe déjà, l'importé est rangé à côté sous « … (importé) », sans rien écraser. Un fichier abîmé est signalé, n'est jamais modifié, et propose ses versions précédentes (date, nom) avec « Restaurer » ; le fichier abîmé est alors gardé de côté.

## Comparer des variantes

Une variante est un projet : on duplique un projet, on renomme la copie (« Cuisine ouverte ») et on la modifie. Sur l'accueil, une case « Comparer » sur chaque projet ; avec 2 à 4 projets cochés, « Comparer » ouvre l'écran de comparaison (`#/comparer/<id>,<id>`), en lecture seule :

- une colonne par variante, dans l'ordre où elles ont été cochées, avec « Ouvrir » ;
- le plan de chaque variante dans son état Projet (un plan par niveau), la surface totale et celle de chaque pièce (précédée du nom de son niveau s'il y en a plusieurs), le nombre de murs cassés et ajoutés ; budget et total comptent tous les niveaux ;
- les lignes de budget alignées par libellé : montant et quantité, « à renseigner » pour un prix inconnu, « — » si la ligne n'existe pas dans la variante ; sous-totaux, total (« Provisoire » s'il manque des prix) ;
- l'écart de chaque total avec la première variante, marqué « provisoire » si un des deux totaux l'est ;
- « Le moins cher » sur la variante au total le plus bas, seulement si tous les totaux sont complets et différents ; sinon une phrase invite à renseigner les prix ;
- « Imprimer » : pages A4 paysage, l'en-tête des variantes répété sur chaque page.

## Éditeur

```
┌──────────────────────────────────────────────────────────────┐
│ ← Projet [Niveau ▾] Annuler Rétablir [Existant|Projet] [2D|3D|2D+3D]│
├────────┬───────────────────────────────────────┬─────────────┤
│ Outils │                                       │ Propriétés  │
│   ou   │            Plan / Vue 3D              │     ou      │
│Catalogue                                       │   Budget    │
├────────┴───────────────────────────────────────┴─────────────┤
│ Enregistré     Surface 47,10 m²     Total provisoire 1 329 € │
└──────────────────────────────────────────────────────────────┘
```

Le total reste visible en permanence : celui du logement entier, tous niveaux. À chaque changement de prix, afficher brièvement l'écart (« +100 € »). Avec plusieurs niveaux, la surface est précédée du nom du niveau affiché.

Le menu « Niveau affiché », à côté du nom du projet, passe d'un niveau à l'autre (du plus haut au plus bas) ; Page précédente et Page suivante montent ou descendent d'un niveau. Changer de niveau efface la sélection et n'entre pas dans l'historique ; Annuler ramène au niveau du changement annulé.

La vue Existant est en lecture seule une fois qu'un mur a été démoli ou ajouté ; un message propose de passer en vue Projet. Les meubles posés n'apparaissent que dans la vue Projet.

## Panneau de gauche

Quatre sections repliables, **Niveaux**, **Outils**, **Électricité et eau** et **Catalogue**. Dans le catalogue, chaque catégorie (ensembles, pièces, « Mes produits ») se replie aussi ; une recherche ouvre les catégories qui ont des résultats. L'état ouvert ou fermé est une préférence d'affichage, gardée par le navigateur et non dans le projet. Les raccourcis clavier des outils restent actifs quand la section Outils est fermée.

**Niveaux** (fermée par défaut, avec le nombre de niveaux) : la liste des niveaux du plus haut au plus bas, avec la hauteur de leur sol ; un clic affiche le niveau. « + Ajouter un niveau » en crée un vide au-dessus du plus haut et l'affiche. Sous « Niveau affiché » : son nom, la hauteur de son sol (négative pour un sous-sol), « Reprendre les murs de « … » » sur un niveau sans murs qui a un niveau en dessous, et « Supprimer » (sauf le niveau principal ; confirmation si le niveau n'est pas vide, annulable).

Choisir un objet ou un ensemble du catalogue active la pose : un aperçu suit le curseur, accroché comme il le sera ; un clic pose, Échap annule. Poser un meuble passe en vue Projet.

## Outils

| Outil | Touche | Comportement |
|---|---|---|
| Sélection | V | Clic pour choisir, glisser pour déplacer |
| Mur | M | Clics en chaîne, Échap ou double-clic pour finir. Mode Manuel ou Automatique (étape 6) |
| Porte | P | Se place sur le mur survolé |
| Fenêtre | F | Idem |
| Couper | C | Clic sur le mur à diviser |
| Casser | K | Clic sur un mur, confirmation si besoin |
| Mesurer | L | Deux clics, rien n'est enregistré |
| Électricité et eau | E | Pose le type choisi dans la section « Électricité et eau » (prise par défaut) ; un aperçu suit le curseur, accroché au mur |
| Tracé | — | Gaine, alimentation ou évacuation, choisie dans la section « Électricité et eau » (« Tracés (au mètre) »). Clic par clic ; le sommet s'accroche aux points, aux autres tracés et aux angles de 45° (cercle repère) ; la longueur s'affiche pendant le tracé. Double-clic ou Entrée termine, Échap annule le tracé en cours, Alt : sans accrochage |

Aussi : `Ctrl+Z`, `Ctrl+Maj+Z`, `Ctrl+D` dupliquer, `R` tourner de 90°, `Suppr` supprimer, espace maintenu pour déplacer la vue, molette pour zoomer. Sur Mac, `Cmd` remplace `Ctrl`. Les raccourcis sont inactifs pendant la saisie dans un champ.

Pendant le tracé d'un mur, taper un nombre fixe sa longueur ; Entrée valide. Maintenir Alt désactive l'accrochage.

**Tracé Manuel ou Automatique (outil Mur).** Le mode Automatique demande une image de fond mise à l'échelle ; sinon il est grisé et le panneau dit pourquoi. Une étiquette sur le plan rappelle le mode actif. En Automatique :

- le point s'accroche à l'axe des murs de l'image (repère en losange), à leurs extrémités et à leurs raccords, et l'épaisseur du trait devient celle des nouveaux murs (modifiable) ; les nœuds et murs déjà tracés restent prioritaires ;
- « Détecter les murs » affiche des propositions en pointillés violets. Un clic en sélectionne une (Accepter ce mur, Rejeter) ; « Tout accepter » les ajoute en une seule opération, annulable par un seul `Ctrl+Z` ; « Tout rejeter » les efface. Rien n'est ajouté sans validation ;
- les portes (P, avec leur arc), fenêtres (F) et passages (—) lus dans les murs proposés s'affichent aussi en pointillés. Case « Avec les portes et fenêtres », cochée par défaut : à l'acceptation, elles sont percées avec la largeur lue et, pour une porte, le sens d'ouverture lu ; hauteur et allège prennent les valeurs par défaut. Une ouverture qui ne tient pas est signalée dans le message ;
- les murs droits et les murs en biais (pan coupé, mur oblique, entre 8° et 82° environ) sont lus, avec leurs portes, fenêtres et passages, et raccordés à leurs voisins ; un mur presque droit mais légèrement penché (image scannée de travers) n'est pas lu : il se trace à la main ;
- une image illisible affiche un message et repasse en mode Manuel. L'analyse se fait dans le navigateur, sans sortie réseau.

Sur le plan, en haut à droite : zoomer, dézoomer, recentrer, un bouton qui affiche ou masque le quadrillage, et une liste pour la taille des carreaux : 10 cm, 25 cm, 50 cm, 1 m (par défaut) ou 2 m. Avec des carreaux de moins d'un mètre, une ligne plus marquée tous les mètres. Quand on dézoome au point que les lignes seraient serrées à moins de 8 pixels, les carreaux s'agrandissent par 10 pour rester lisibles (1 m devient 10 m), puis reviennent à la taille choisie en rezoomant. Ces choix sont des préférences d'affichage gardées par le navigateur : ils ne modifient pas le projet et n'entrent pas dans l'historique.

## Représentation sur le plan

| Élément | Aspect |
|---|---|
| Mur existant | Plein, gris foncé |
| Mur nouveau | Plein, bleu, marqué « N » |
| Mur démoli | Contour rouge en pointillés, marqué « D » |
| Structure inconnue | Point d'interrogation quand le mur est sélectionné |
| Pièce | Nom et surface au centre |
| Meuble | Vue de dessus, trait épais du côté avant (le dos va contre le mur) |
| Meuble posé en hauteur | Contour en pointillés, plus transparent |
| Objet en conflit | Contour orange et icône |
| Point électrique | Cercle avec son repère (P, PS, I, L, R) |
| Point d'eau | Carré avec son repère (E, Év) |
| Point à créer | Bleu |
| Point déposé | Rouge, en pointillés, barré |
| Niveau du dessous | Murs gris clair transparents, sous le plan ; bouton « niveaux » à côté du quadrillage pour les masquer |

Ne jamais compter sur la couleur seule.

## Panneaux

**Propriétés d'un mur :** longueur, épaisseur, hauteur, structure, un revêtement par face (« Côté Séjour », « Côté Chambre ») ; boutons Couper, Casser ou Restaurer, Supprimer. Modifier la longueur déplace le nœud `b`, et les murs reliés suivent.

**Propriétés d'une pièce :** nom, surface, revêtement du « Sol » et des « Murs de la pièce (N faces) » (« Différents selon les murs » s'ils ne sont pas tous pareils).

**Revêtements :** pour chaque surface, « Revêtement » (« Aucun » dans l'Existant ; « Comme l'existant (parquet) » dans le Projet ; puis les matières), « Teinte », et dans le Projet la case « À poser (travaux) », cochée en choisissant une matière, avec « Prix posé, au m² (€) » (vide = à renseigner). En dessous : « Surface : 12,35 m² » et le coût ou « prix à renseigner ». Changer de matière reprend sa teinte par défaut et garde les travaux et le prix. Chaque changement s'annule avec `Ctrl+Z`. En 3D, les sols et les faces prennent leur matière et leur teinte ; sur le plan, à l'écran comme à l'impression, le sol prend sa teinte (légèrement transparente, pour laisser voir le plan de fond).

**Propriétés d'un point électrique ou d'eau :** état, type, hauteur depuis le sol, prix de la création ou de la dépose (vide = à renseigner), « Même prix pour N autres … sans prix », Déposer ou Garder (vue Projet), Supprimer.

**Noms des pièces** (panneau de droite, sous « Plan de fond », quand une image de fond est posée) : « Lire les noms sur l'image » lit les noms écrits dans chaque pièce (barre d'avancement en %). Les propositions s'affichent pièce par pièce : nom lu, surface, nom actuel (« aujourd'hui « Bureau » » ou « sans nom »), case cochée sauf si la pièce a déjà un nom. « Appliquer (N) » nomme les pièces cochées en une seule opération ; « Fermer » ne change rien. Sans pièce fermée, le panneau le dit ; sans nom reconnu ou image illisible, un message invite à nommer les pièces à la main.

**Propriétés d'un tracé :** état, type, longueur sur le plan, « Montées et descentes », longueur comptée, prix du mètre (vide = à renseigner), coût du tracé, « Même prix pour N autres tracés de ce type sans prix », Déposer ou Garder (vue Projet), Supprimer (aussi touche Suppr). Avec l'outil Sélection, un clic sur le trait sélectionne le tracé ; ses sommets se glissent, avec le même accrochage qu'au tracé. « Compter les verticales (x m) », proposé quand le tracé relie des points, reprend comme montées et descentes la longueur des verticales dessinées en 3D.

**Tracés en 3D :** tubes orange (gaine, sous le plafond), bleus (alimentation) et gris plus épais (évacuation, au ras du sol), avec une verticale vers chaque point relié ; un clic sélectionne le tracé. La case « Afficher les gaines et tuyaux », présente dès qu'un tracé existe, les masque ; c'est une préférence d'affichage gardée par le navigateur.

**Propriétés d'un objet :** nom, dimensions, rotation, hauteur de pose, prix, lien, modèle 3D, couleur, « Je l'ai déjà ».

**Modèle 3D :** « Choisir un fichier .glb… » envoie un modèle personnel (GLB en un seul fichier, textures comprises, 50 Mo au plus) ; un refus s'affiche en message (« Modèle refusé : … »). Ensuite : « ✓ Modèle personnel, à l'échelle de l'objet » (ou « ⚠ Modèle illisible » : les formes simples restent), « Remplacer… » et « Retirer le modèle ». Le modèle vaut pour tous les objets identiques ; l'ajout et le retrait s'annulent avec `Ctrl+Z`.

**Catalogue :** recherche, catégories, ensembles, « Mes produits », « Ajouter depuis un lien ».

**Ajouter depuis un lien** : fenêtre en deux temps. 1) Lien de la page, « Lire la page » ou « Saisir à la main » ; la liste des sites lus se modifie dans « Sites lus ». 2) Formulaire à vérifier : nom, type (forme 3D), largeur, profondeur, hauteur en cm, prix (vide = inconnu), marque, lien, chaque valeur lue suivie de sa provenance (« Lu dans : données produit de la page »). Si l'ordre des dimensions est incertain, un avertissement et « Inverser largeur et profondeur ». Case « Télécharger la photo du produit » (si la page en indique une) et case « Garder aussi dans ma bibliothèque », cochées par défaut. La photo s'affiche ensuite en tête des propriétés de l'objet. « Ajouter à « Mes produits » » range le produit et lance sa pose. En cas d'échec, le même formulaire s'ouvre vide, avec le message et le lien conservé. Sous le lien, « Le site refuse ? Utilise ton navigateur (tous les sites) » déplie le bouton « → Mon Plan 3D » à glisser dans la barre de favoris, avec son mode d'emploi ; un clic dessus dans l'application ne fait rien. Cliqué sur la page d'un produit, il ouvre l'application dans un nouvel onglet, sur le dernier projet ouvert, avec le formulaire prérempli (ou l'accueil, « Produit reçu depuis ton navigateur : ouvre un projet pour l'ajouter »).

**Prix à vérifier** : dans les propriétés d'un objet, « ⚠ Prix à vérifier : noté le JJ/MM/AAAA » au-delà de 30 jours, avec « Actualiser le prix » si le produit a un lien ; dans le budget, « · à vérifier » après le montant.

**Catalogue étendu** : sous chaque pièce (cuisine, chambre, salon, salle de bain, entrée, bureau, rangement), les tailles courantes du commerce (meubles bas de 30 à 80 cm, lits de 90 à 180 cm, armoires 1 à 3 portes, meubles vasque…), sans prix.

**Ma bibliothèque** : section du catalogue listant les produits gardés pour tous les projets, avec dimensions et prix (« prix ? » s'il est inconnu). Un clic pose le produit comme un objet du catalogue ; « × » le retire de la bibliothèque, sans toucher aux projets. Dans les propriétés d'un objet, « Garder dans ma bibliothèque », remplacé par « ✓ Dans ma bibliothèque » une fois fait. Dans l'aperçu d'un import CSV, la case « Ajouter aussi à ma bibliothèque » est cochée par défaut.

**Chercher chez…** : sous chaque catégorie, « Chercher « cuisine » chez : IKEA · But · Leroy Merlin » ; pendant une recherche, la même ligne avec les mots tapés. Chaque lien s'ouvre dans un nouvel onglet (`noopener noreferrer`). IKEA ouvre sa recherche ; But et Leroy Merlin ouvrent leur accueil tant que leur adresse de recherche n'est pas vérifiée (leurs sites refusent la lecture automatique). L'application ne lit pas ces pages.

**Importer une liste (CSV)** : sous le catalogue, avec un lien « Modèle à remplir » qui télécharge un fichier prêt pour Excel. Le fichier choisi ouvre un aperçu : nombre de produits à ajouter, produits déjà présents ignorés, lignes à corriger avec leur numéro et la raison, tableau des produits (dimensions, prix ou « à renseigner »). « Ajouter N produits » les range dans « Mes produits » en une seule opération ; « Annuler » ou Échap ne change rien. Un fichier sans les colonnes obligatoires est refusé par un message.

**Budget :** les deux sous-totaux, les lignes modifiables, « Ajouter des travaux », export CSV. Avec plusieurs niveaux, le titre nomme le niveau affiché, son total devient « Total du niveau », et une partie « Logement entier » donne le total de chaque niveau (un clic l'affiche) et le total du logement ; l'export CSV contient tous les niveaux. Les points électriques et d'eau apparaissent dans les travaux, regroupés (« Prises à créer × 3 ») ; cliquer sur une telle ligne sélectionne un de ses points. Les tracés aussi, avec leur longueur totale (« Gaines électriques à créer · 6,70 m ») ; un clic sélectionne un de ces tracés. Les revêtements à poser aussi, avec leur surface (« Murs Séjour : peinture · 46,98 m² ») ; un clic sélectionne la pièce ou un des murs, où se saisit le prix au m². Cliquer sur une ligne sélectionne l'objet ou le mur dans le plan. Les prix manquants apparaissent en premier.

## Imprimer et capturer

- « Imprimer », dans la barre du haut, ouvre un aperçu en pages A4 paysage : le plan de la vue affichée (Existant ou Projet) avec les pièces, leurs surfaces et un quadrillage de 1 m, puis le budget (lignes, sous-totaux, total ou total provisoire). Avec plusieurs niveaux : un plan par niveau, du plus bas au plus haut, puis le budget de chaque niveau et le total du logement. « Imprimer » ouvre la fenêtre d'impression du navigateur (on peut y choisir « Enregistrer en PDF ») ; « Fermer » revient au plan, sans rien changer au projet.
- « Capture », dans la barre de la vue 3D, enregistre l'image affichée en PNG (`<nom du projet> - 3D.png`).
- Vue 3D à plusieurs niveaux : les niveaux du dessous apparaissent sous le niveau affiché ; ceux du dessus seulement si « Afficher les niveaux au-dessus » est cochée (préférence du navigateur). Seul le niveau affiché réagit aux clics.

## États à prévoir

- Projet vide : inviter à importer un plan ou à tracer un mur.
- Pièce non fermée : signaler l'extrémité libre la plus proche d'un autre mur.
- Sauvegarde impossible : message persistant et bouton pour télécharger le projet.
- 3D indisponible : expliquer et garder la 2D utilisable.
- Import refusé : « Ce site ne permet pas la lecture automatique. Tu peux saisir le produit toi-même. »

## Accessibilité

Navigation au clavier dans les panneaux, focus visible, contraste suffisant, libellés sur tous les boutons à icône.
