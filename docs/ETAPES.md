# Étapes de construction

Une étape à la fois. Chacune laisse une application qui fonctionne. Cocher une case seulement après vérification.

## Étape 1 : Fondations et murs

Mise en place du projet, schéma, serveur local, sauvegarde, tracé des murs en 2D, annuler/rétablir.

- [x] `npm install` puis `npm run dev` suffisent pour démarrer
- [x] Le fichier de test s'ouvre et s'affiche correctement
- [x] Je trace une pièce de 4 × 3 m en tapant les longueurs
- [x] Un mur qui en touche un autre crée un nœud commun
- [x] Couper un mur conserve ses propriétés et replace ses ouvertures (test unitaire)
- [x] Après rechargement, le dessin est intact
- [x] Le serveur n'est pas joignable depuis un autre appareil du réseau

## Étape 2 : Plan complet

Image de fond et mise à l'échelle, portes, fenêtres, pièces, surfaces, mesure.

- [x] Sur une image, deux points et une distance donnent la bonne échelle
- [x] Les trois surfaces du fichier de test sont exactes à 0,0001 m² près
- [x] Une cloison qui ne ferme pas de pièce réduit la surface de son emprise
- [x] Une porte suit son mur quand il se déplace et n'en dépasse jamais
- [ ] Je retrace mon propre plan et l'écart avec les cotes connues est expliqué

## Étape 3 : Vue 3D

Murs, ouvertures, sols, vue orbitale, vue intérieure, sélection partagée, écran partagé.

- [x] Les angles sont nets, sans trou ni scintillement
- [x] Portes et fenêtres sont percées au bon endroit, y compris sur un mur en biais
- [x] La 3D n'est pas en miroir par rapport au plan
- [x] Modifier un mur en 2D se voit aussitôt en 3D
- [x] Je peux entrer dans une pièce et regarder autour de moi

## Étape 4 : Casser, construire, chiffrer

Statuts des murs, vues Existant et Projet, avertissement, budget, lignes de travaux, export CSV.

- [x] Casser `w8` donne exactement les valeurs du second tableau de `DONNEES.md`
- [x] Restaurer `w8` ramène celles du premier
- [x] Un seul `Ctrl+Z` annule la démolition et sa ligne de coût
- [x] Un mur inconnu ou porteur affiche l'avertissement complet
- [x] Casser un mur porteur crée une ligne sans prix et un total provisoire
- [x] Je casse seulement une moitié de mur après l'avoir coupé
- [x] Le CSV s'ouvre dans Excel avec accents et décimales corrects

**À ce stade, l'application répond déjà à la question principale.** Faire une pause et l'utiliser vraiment.

## Étape 5 : Meubler

Catalogue générique d'environ 30 objets, ensembles, déplacement, accrochage, conflits, couleurs.

- [ ] Je pose une cuisine et une chambre en moins de deux minutes
- [x] Changer les dimensions adapte la forme sans modifier les autres objets
- [x] Un meuble s'aligne contre un mur en biais
- [x] Aucun objet générique n'a de prix inventé
- [x] « Je l'ai déjà » retire l'objet du total
- [x] La 3D reste fluide avec 60 murs et 100 objets

Objets de départ :

- **Cuisine :** meuble bas, meuble haut, évier, plaque, four, réfrigérateur, lave-vaisselle, îlot, table, chaise
- **Chambre :** lit simple, lit double, chevet, commode, armoire
- **Salon :** canapé, fauteuil, table basse, meuble TV, bibliothèque, tapis
- **Salle de bain :** douche, baignoire, lavabo, WC, lave-linge
- **Autres :** bureau, chaise de bureau, étagère, luminaire, plante

## Étape 6 : Tracé automatique

Choix du mode de tracé Manuel ou Automatique, accrochage aux traits de l'image de fond, détection des murs proposés à la validation. Tout se fait en local.

- [x] Le mode Manuel se comporte exactement comme avant
- [x] Le mode Automatique est indisponible, avec une explication, tant que l'image de fond n'est pas mise à l'échelle
- [x] En semi-automatique, suivre un mur de l'image d'exemple donne un mur aligné et une épaisseur proposée à ± 1 cm
- [x] « Détecter les murs » propose les murs extérieurs et les cloisons principales du plan d'exemple, avec des nœuds communs aux angles
- [x] Rien n'est ajouté sans validation, et un seul `Ctrl+Z` annule l'acceptation
- [x] Les écarts avec les surfaces connues du plan d'exemple sont affichés et expliqués
- [x] Une image illisible renvoie vers le tracé manuel avec un message clair
- [x] Aucune sortie réseau pendant l'analyse
- [x] Ajout demandé le 15/12/2026 : portes (arc d'ouverture), fenêtres (traits fins dans le mur) et passages lus avec les murs, proposés et percés seulement à l'acceptation ; les 4 portes du plan d'exemple sont trouvées, avec leur sens

## Étape 7 : Produits réels

Commencer par contrôler, sur un ou deux liens fournis par l'utilisateur, ce que les pages contiennent et ce que les conditions des sites prévoient. Lui présenter le constat avant de coder l'import.

- [x] La saisie manuelle fonctionne entièrement sans Internet
- [x] Les pages fictives sont lues correctement : complète, sans prix, sans dimensions, prix avec virgule
- [x] Un refus du site ouvre le formulaire manuel avec le lien conservé
- [x] Aucun produit n'est ajouté sans validation
- [x] Une adresse locale ou un domaine absent de la liste est refusé, même après redirection
- [x] Un prix de plus de 30 jours est signalé
- [x] Une liste CSV préparée dans un tableur s'importe après un aperçu ; les lignes fautives sont signalées avec leur numéro sans bloquer les autres
- [x] Dans la liste, un prix vide reste inconnu, jamais 0, et un produit déjà présent n'est pas dupliqué
- [ ] Un modèle de fichier CSV se télécharge et s'ouvre dans Excel avec accents et décimales corrects
- [x] Le catalogue générique propose les tailles standard courantes pour chaque pièce, entrée comprise, sans aucun prix
- [x] Un produit gardé dans la bibliothèque se pose dans un autre projet avec son prix ; le projet garde sa copie même si on le retire de la bibliothèque
- [x] Un fichier de bibliothèque abîmé est signalé et jamais écrasé

## Étape 8 : Finitions

Export et import d'un projet complet, capture de la 3D, impression du plan avec surfaces et budget, duplication de projet, réglages, messages d'erreur.

- [x] Un projet exporté puis réimporté est identique, image comprise
- [x] L'impression tient sur des pages A4 lisibles
- [x] Un fichier de projet abîmé n'est pas écrasé et une version précédente peut être restaurée
- [x] Le parcours complet passe dans Playwright : ouvrir, casser, meubler, vérifier le total

## Étape 9 : Variantes chiffrées

Ajout demandé le 15/12/2026. Comparer côte à côte deux à quatre versions d'un même logement (par exemple « cuisine ouverte » et « cuisine fermée ») et leur coût. Une variante est un projet à part entière, créé avec « Dupliquer » puis modifié : le format des projets ne change pas. Limite assumée : corriger l'état existant dans une variante ne le corrige pas dans les autres.

- [x] Depuis l'accueil, on coche 2 à 4 projets et on les compare
- [x] Pour chaque variante : plan du projet, surfaces des pièces, murs cassés et ajoutés, sous-totaux et total (provisoire si des prix manquent)
- [x] Les lignes de budget sont alignées d'une variante à l'autre ; une ligne absente d'une variante est marquée « — », un prix inconnu « à renseigner », jamais 0
- [x] L'écart de chaque total avec la première variante est affiché, et le total le plus bas est signalé (seulement si tous les totaux sont complets)
- [x] La comparaison ne modifie aucun projet et s'imprime sur des pages A4

## Étape 10 : Électricité et eau

Ajout demandé le 15/12/2026. Placer sur le plan les points électriques (prises, prises spécialisées, interrupteurs, points lumineux, prises réseau) et les points d'eau (arrivées, évacuations), et chiffrer ceux qu'on crée ou qu'on dépose. Nouveau format de projet (version 2) avec migration.

- [x] Un projet de la version 1 s'ouvre sans perte (migration vers la version 2) ; son fichier d'origine reste dans les versions précédentes
- [x] L'outil « Électricité et eau » pose chaque type de point ; un point mural s'accroche à la face du mur le plus proche, un point lumineux reste où on clique
- [x] Posé en vue Projet, un point est « à créer » ; un point existant peut être « déposé » en vue Projet (barré, gardé) ; « Supprimer » corrige une erreur de saisie
- [x] Chaque point à créer ou à déposer a un prix, inconnu par défaut ; le budget les regroupe par type et par prix dans les Travaux ; un prix inconnu rend le total provisoire
- [x] Chaque type a son symbole sur le plan (jamais la couleur seule) et apparaît en 3D à sa hauteur
- [x] Les variantes, l'impression et l'export CSV comptent ces points

## Étape 11 : Plusieurs niveaux

Ajout demandé le 16/12/2026. Décrire un logement sur plusieurs niveaux (étages, sous-sol, mezzanine) : chaque niveau a son plan, son image de fond, ses pièces, ses meubles, ses points et ses travaux ; le catalogue et les réglages sont communs. Nouveau format de projet (version 3) avec migration.

- [x] Un projet de la version 2 (ou 1) s'ouvre sans perte : son plan devient le « Niveau principal », à la hauteur 0
- [x] On ajoute, renomme, règle la hauteur du sol et supprime un niveau (le niveau principal ne se supprime pas) ; on passe d'un niveau à l'autre sans rien perdre, et annuler fonctionne d'un niveau à l'autre
- [x] En 2D, le niveau du dessous peut s'afficher en transparence pour tracer par-dessus ; on peut reprendre ses murs comme point de départ d'un niveau vide
- [x] En 3D, les niveaux sont empilés à leur hauteur ; ceux au-dessus du niveau affiché sont masqués par défaut
- [x] Le budget montre le niveau affiché, le sous-total de chaque niveau et le total du logement ; la barre d'état, l'export CSV, l'impression et les variantes comptent tous les niveaux

## Étape 12 : Murs en biais sur l'image

Ajout demandé le 16/12/2026. Le tracé automatique (étape 6) ne lit que les murs horizontaux et verticaux de l'image ; il lit désormais aussi les murs en biais (pan coupé, angle ouvert, mur oblique). Le tracé à la main acceptait déjà toutes les directions. Le format des projets ne change pas.

- [x] « Détecter les murs » propose aussi les murs en biais (entre 10° et 80° environ), raccordés aux murs voisins par des nœuds communs ; les pièces se ferment et leurs surfaces sont justes à 1 % près
- [x] Portes, fenêtres et passages sont aussi lus sur un mur en biais, avec le sens d'ouverture des portes
- [x] En semi-automatique, suivre un mur en biais de l'image donne un mur aligné sur son axe et l'épaisseur proposée à ± 1 cm
- [x] Un trait fin en biais (meuble, cote, hachure) n'est pas pris pour un mur ; un plan sans mur en biais donne exactement les mêmes propositions qu'avant

## Étape 13 : Circuits et canalisations

Ajout demandé le 16/12/2026. Relier les points électriques et d'eau (étape 10) par des tracés : gaines électriques, tuyaux d'alimentation d'eau, tuyaux d'évacuation, avec leur longueur pour les chiffrer au mètre. Nouveau format de projet (version 4) avec migration.

- [x] Un projet des versions 1 à 3 s'ouvre sans perte (migration vers la version 4), sans aucun tracé
- [x] L'outil « Tracé » pose une gaine, une alimentation ou une évacuation point par point, accrochée aux points électriques et d'eau, aux sommets des autres tracés et aux angles de 45° ; double-clic ou Entrée termine, Échap annule
- [x] Chaque tracé affiche sa longueur ; on peut y ajouter les montées et descentes dans les murs ; tracé en vue Projet, il est « à créer » ; un tracé existant se dépose en vue Projet ; « Supprimer » corrige une erreur
- [x] Prix au mètre, inconnu par défaut ; le budget regroupe les tracés par type, statut et prix avec leur longueur totale, arrondie au centime ; un prix inconnu rend le total provisoire
- [x] Chaque type a son trait sur le plan (jamais la couleur seule), repris à l'impression avec une légende ; l'export CSV, les variantes et les niveaux comptent les tracés

## Étape 14 : Tracés en 3D

Ajout demandé le 16/12/2026. Voir les gaines et tuyaux de l'étape 13 dans la vue 3D. Aucun changement du format de projet.

- [x] Chaque tracé s'affiche en 3D comme un tube à la hauteur de son type (gaine sous le plafond, alimentation et évacuation près du sol), avec une verticale jusqu'à chaque point électrique ou d'eau qu'il relie
- [x] Chaque type a sa couleur et son diamètre ; vue Projet : les tracés après travaux (sans les déposés) ; vue Existant : sans les tracés à créer ; un clic sélectionne le tracé
- [x] Une case « Afficher les gaines et tuyaux » les masque ou les montre, gardée comme préférence d'affichage
- [x] Dans les propriétés, « Compter les verticales » reprend la longueur des verticales dessinées en 3D comme montées et descentes, en une seule opération annulable

## Étape 15 : Modèles 3D personnels

Ajout demandé le 16/12/2026. Donner à un meuble son propre modèle 3D (fichier GLB, téléchargé ou créé par l'utilisateur) à la place des formes simples. Nouveau format de projet (version 5) et de bibliothèque (version 2), avec migrations. Le chargement se fait avec le lecteur GLB fourni par three, sans nouvelle dépendance.

- [x] Un projet des versions 1 à 4 et une bibliothèque de la version 1 s'ouvrent sans perte, sans aucun modèle
- [x] Dans les propriétés d'un objet, « Modèle 3D » accepte un fichier .glb de 50 Mo au plus ; le serveur refuse avec un message clair un fichier qui n'est pas un GLB, qui dépend d'un autre fichier ou d'une adresse web, ou qui demande un décodeur supplémentaire (compression Draco, Meshopt, textures Basis)
- [x] En 3D, le modèle remplace les formes simples de tous les objets de ce produit : agrandi ou réduit sans déformation pour tenir dans les dimensions de l'objet, centré, posé à sa hauteur de pose, tourné avec lui ; « Retirer le modèle » revient aux formes simples ; un modèle illisible laisse les formes simples et le dit
- [x] Le plan 2D et le budget ne changent pas ; l'export d'un projet contient ses modèles et l'import les restaure ; la bibliothèque garde le modèle d'un produit

## Étape 16 : Noms des pièces lus sur l'image

Ajout demandé le 16/12/2026. Lire les noms écrits sur l'image du plan (Séjour, Cuisine, Chambre 2, SdB…) et les proposer pour les pièces tracées. Nouvelle dépendance acceptée : `tesseract.js` (reconnaissance de texte, Apache-2.0) et `@tesseract.js-data/fra` (données françaises, MIT), servis par l'application elle-même. Aucun changement du format de projet.

- [x] « Lire les noms sur l'image » (image de fond présente et pièces fermées) analyse l'image dans le navigateur ; aucun fichier n'est demandé ailleurs qu'au serveur local (moteur, données françaises et image)
- [x] Un mot lu dans une pièce est proposé s'il correspond à un nom de pièce connu, même mal lu d'une lettre ou abrégé (SdB, WC, Séj., Ch. 2), avec son numéro ; les surfaces, cotes et textes inconnus sont ignorés
- [x] Les propositions s'affichent pièce par pièce, avec le nom actuel ; rien n'est changé sans validation ; « Appliquer » nomme les pièces cochées en une seule opération annulable ; une pièce déjà nommée n'est pas cochée par défaut
- [x] Une image illisible ou sans nom reconnu affiche un message clair ; l'analyse est faite une seule fois par image

## Étape 17 : Revêtements

Ajout demandé le 17/12/2026. Personnaliser les sols et les murs : une matière (parquet, carrelage, béton ciré, moquette, peinture, faïence, lambris) et une teinte, une face de mur à la fois ou tous les murs d'une pièce, et chiffrer au m² ce qu'on pose dans le Projet. Motifs dessinés par l'application, sans image ni nouvelle dépendance. Nouveau format de projet (version 6) avec migration.

- [x] Un projet des versions 1 à 5 s'ouvre sans perte (migration vers la version 6) : une couleur de mur devient une peinture sur ses deux faces, une couleur de sol un sol uni, déjà en place et sans prix ; le budget ne change pas
- [x] Pour un sol, une matière parmi couleur unie, parquet, carrelage, béton ciré, moquette ; pour un mur, peinture, carrelage (faïence), lambris ; chacune avec sa teinte, visible en 3D avec son motif à taille réelle
- [x] Chaque face d'un mur a son revêtement, nommée d'après la pièce qu'elle regarde (« Côté Séjour ») ; « Murs de la pièce » change toutes les faces d'une pièce en une seule opération annulable
- [x] Dans le Projet, une surface sans revêtement à elle garde celui de l'Existant ; un revêtement choisi dans le Projet est « à poser », avec un prix au m² à renseigner ; décocher « À poser » le rend gratuit ; dans l'Existant, rien ne coûte
- [x] Le budget compte la surface exacte (sol de la pièce ; faces de mur angles compris, ouvertures retirées) : tour du Séjour du fichier de test = 46,98 m² ; il regroupe les murs par pièce, matière et prix ; l'export CSV, l'impression, les variantes et les niveaux comptent ces lignes

## Étape 18 : Import depuis le navigateur

Ajout demandé le 17/12/2026. Conforama, But et Leroy Merlin refusent la lecture automatique, même par un navigateur piloté ; ces refus ne sont pas contournés. À la place, un favori « → Mon Plan 3D », cliqué sur la page d'un produit, envoie à l'application la page que l'utilisateur regarde. Aucune dépendance ajoutée, aucun changement du format de projet.

- [x] Le constat est fait : réponse de Conforama, But et Leroy Merlin au lecteur de l'application et à un navigateur piloté
- [x] « Ajouter depuis un lien » propose le favori « → Mon Plan 3D », à glisser dans la barre de favoris, avec son mode d'emploi
- [x] Cliqué sur la page d'un produit de n'importe quel site, le favori ouvre l'application sur le dernier projet, avec le formulaire prérempli et la provenance de chaque valeur ; sans projet ouvert, l'accueil invite à en ouvrir un
- [x] Aucune requête n'est faite vers le site ; la page reçue ne reste pas dans l'adresse ; rien n'est ajouté sans validation
- [x] Les dimensions écrites dans un onglet replié de la page sont lues ; le texte des scripts ne l'est pas
- [ ] Essayé par l'utilisateur sur une vraie page Conforama, But et Leroy Merlin

## Idées pour plus tard

Aucune pour l’instant.
