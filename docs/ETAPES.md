# Étapes de construction

Une étape à la fois. Chacune laisse une application qui fonctionne. Cocher une case seulement après vérification.

## Étape 1 : Fondations et murs

Mise en place du projet, schéma, serveur local, sauvegarde, tracé des murs en 2D, annuler/rétablir.

- [ ] `npm install` puis `npm run dev` suffisent pour démarrer
- [ ] Le fichier de test s'ouvre et s'affiche correctement
- [ ] Je trace une pièce de 4 × 3 m en tapant les longueurs
- [ ] Un mur qui en touche un autre crée un nœud commun
- [ ] Couper un mur conserve ses propriétés et replace ses ouvertures (test unitaire)
- [ ] Après rechargement, le dessin est intact
- [ ] Le serveur n'est pas joignable depuis un autre appareil du réseau

## Étape 2 : Plan complet

Image de fond et mise à l'échelle, portes, fenêtres, pièces, surfaces, mesure.

- [ ] Sur une image, deux points et une distance donnent la bonne échelle
- [ ] Les trois surfaces du fichier de test sont exactes à 0,0001 m² près
- [ ] Une cloison qui ne ferme pas de pièce réduit la surface de son emprise
- [ ] Une porte suit son mur quand il se déplace et n'en dépasse jamais
- [ ] Je retrace mon propre plan et l'écart avec les cotes connues est expliqué

## Étape 3 : Vue 3D

Murs, ouvertures, sols, vue orbitale, vue intérieure, sélection partagée, écran partagé.

- [ ] Les angles sont nets, sans trou ni scintillement
- [ ] Portes et fenêtres sont percées au bon endroit, y compris sur un mur en biais
- [ ] La 3D n'est pas en miroir par rapport au plan
- [ ] Modifier un mur en 2D se voit aussitôt en 3D
- [ ] Je peux entrer dans une pièce et regarder autour de moi

## Étape 4 : Casser, construire, chiffrer

Statuts des murs, vues Existant et Projet, avertissement, budget, lignes de travaux, export CSV.

- [ ] Casser `w8` donne exactement les valeurs du second tableau de `DONNEES.md`
- [ ] Restaurer `w8` ramène celles du premier
- [ ] Un seul `Ctrl+Z` annule la démolition et sa ligne de coût
- [ ] Un mur inconnu ou porteur affiche l'avertissement complet
- [ ] Casser un mur porteur crée une ligne sans prix et un total provisoire
- [ ] Je casse seulement une moitié de mur après l'avoir coupé
- [ ] Le CSV s'ouvre dans Excel avec accents et décimales corrects

**À ce stade, l'application répond déjà à la question principale.** Faire une pause et l'utiliser vraiment.

## Étape 5 : Meubler

Catalogue générique d'environ 30 objets, ensembles, déplacement, accrochage, conflits, couleurs.

- [ ] Je pose une cuisine et une chambre en moins de deux minutes
- [ ] Changer les dimensions adapte la forme sans modifier les autres objets
- [ ] Un meuble s'aligne contre un mur en biais
- [ ] Aucun objet générique n'a de prix inventé
- [ ] « Je l'ai déjà » retire l'objet du total
- [ ] La 3D reste fluide avec 60 murs et 100 objets

Objets de départ :

- **Cuisine :** meuble bas, meuble haut, évier, plaque, four, réfrigérateur, lave-vaisselle, îlot, table, chaise
- **Chambre :** lit simple, lit double, chevet, commode, armoire
- **Salon :** canapé, fauteuil, table basse, meuble TV, bibliothèque, tapis
- **Salle de bain :** douche, baignoire, lavabo, WC, lave-linge
- **Autres :** bureau, chaise de bureau, étagère, luminaire, plante

## Étape 6 : Produits réels

Commencer par contrôler, sur un ou deux liens fournis par l'utilisateur, ce que les pages contiennent et ce que les conditions des sites prévoient. Lui présenter le constat avant de coder l'import.

- [ ] La saisie manuelle fonctionne entièrement sans Internet
- [ ] Les pages fictives sont lues correctement : complète, sans prix, sans dimensions, prix avec virgule
- [ ] Un refus du site ouvre le formulaire manuel avec le lien conservé
- [ ] Aucun produit n'est ajouté sans validation
- [ ] Une adresse locale ou un domaine absent de la liste est refusé, même après redirection
- [ ] Un prix de plus de 30 jours est signalé

## Étape 7 : Finitions

Export et import d'un projet complet, capture de la 3D, impression du plan avec surfaces et budget, duplication de projet, réglages, messages d'erreur.

- [ ] Un projet exporté puis réimporté est identique, image comprise
- [ ] L'impression tient sur des pages A4 lisibles
- [ ] Un fichier de projet abîmé n'est pas écrasé et une version précédente peut être restaurée
- [ ] Le parcours complet passe dans Playwright : ouvrir, casser, meubler, vérifier le total

## Idées pour plus tard

Plusieurs étages, comparaison de variantes chiffrées côte à côte, import de modèles GLB personnels, circuits électriques et points d'eau, lecture assistée du plan à partir d'une image.
