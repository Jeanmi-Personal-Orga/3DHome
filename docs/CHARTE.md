# Charte graphique web — beau et simple

Dec 15, 2026 @Valentin

Cette charte tient en une idée : peu d'éléments, toujours les mêmes, avec beaucoup d'espace. Elle sert de base à n'importe quel site vitrine ; remplace le nom, la couleur d'accent et les polices par celles du projet.

## Les 6 règles d'or

1. **De l'espace partout.** Une section respire : au moins 64 px au-dessus et au-dessous sur ordinateur, 48 px sur mobile. Le vide fait « haut de gamme ».
2. **Une seule couleur d'accent.** Elle sert aux boutons principaux et aux liens, rien d'autre. Le reste du site est en noir, gris et blanc.
3. **Deux polices au maximum.** Une pour les titres, une pour le texte, ou une seule pour tout.
4. **Une action principale par écran.** Un seul bouton plein par section ; les autres actions sont secondaires (contour ou lien).
5. **Des textes courts.** Titres de 8 mots maximum, paragraphes de 3 phrases maximum, lignes de 65 à 75 caractères.
6. **Toujours les mêmes règles.** Mêmes arrondis, mêmes ombres, mêmes espacements d'une page à l'autre. La cohérence compte plus que l'originalité.

## Couleurs

Huit couleurs suffisent. Répartition à respecter : **60 %** de fond clair, **30 %** de texte et de gris, **10 %** d'accent au maximum.

| Rôle | Code | Usage | Contraste sur blanc |
| --- | --- | --- | --- |
| Encre | #111827 | Titres et texte principal | 17,7:1 |
| Texte secondaire | #4B5563 | Paragraphes longs, descriptions | 7,6:1 |
| Texte discret | #6B7280 | Légendes, dates, aides sous les champs | 4,8:1 |
| Accent | #2F5D50 | Boutons principaux, liens, icônes actives | 7,5:1 |
| Accent survol | #244A40 | Bouton ou lien au survol | 9,9:1 |
| Fond | #FFFFFF | Fond principal des pages | — |
| Fond doux | #F7F7F5 | Une section sur deux, cartes, encadrés | — |
| Bordure | #E5E7EB | Traits de séparation, contours de champs et de cartes | — |

Couleurs d'état, uniquement pour les messages : succès **#067647**, erreur **#B42318**. Elles ne servent jamais à décorer.

L'accent vert profond donne un ton calme et élégant. Pour un autre projet, on peut le remplacer par un bleu nuit (#1E3A5F) ou un terracotta (#9A4A2F), à condition de garder un contraste d'au moins 4,5:1 avec le blanc.

## Typographie

Deux polices gratuites (Google Fonts) : **Fraunces** pour les titres, avec un caractère élégant, et **Inter** pour tout le reste, très lisible à l'écran. Version encore plus simple : Inter partout, titres en graisse 600.

| Niveau | Police | Ordinateur | Mobile | Graisse | Interligne |
| --- | --- | --- | --- | --- | --- |
| Titre de page (H1) | Fraunces | 48 px | 36 px | 500 | 1,1 |
| Titre de section (H2) | Fraunces | 36 px | 28 px | 500 | 1,2 |
| Sous-titre (H3) | Inter | 22 px | 20 px | 600 | 1,3 |
| Texte d'introduction | Inter | 20 px | 18 px | 400 | 1,6 |
| Texte courant | Inter | 16 px | 16 px | 400 | 1,6 |
| Petit texte, légendes | Inter | 14 px | 14 px | 400 | 1,5 |
| Bouton | Inter | 16 px | 16 px | 500 | 1 |

Règles d'usage :

- Jamais de texte courant sous 16 px, pour la lisibilité sur mobile.
- Largeur de texte limitée à 680 px environ (65 à 75 caractères par ligne).
- Pas de texte en majuscules sur plus de 3 mots ; les petites étiquettes en majuscules prennent 0,08 em d'espacement.
- Alignement à gauche ; texte centré seulement pour un titre et une phrase courte en haut de section.
- Pas d'italique ni de souligné pour décorer ; le souligné est réservé aux liens dans le texte.

## Espacements et grille

Tous les espacements sont des multiples de 8 px (4 px pour les tout petits écarts). On ne choisit jamais une valeur « à l'œil ».

| Nom | Valeur | Usage |
| --- | --- | --- |
| xs | 4 px | Icône et son texte |
| sm | 8 px | Éléments d'un même groupe |
| md | 16 px | Champs d'un formulaire, paragraphes |
| lg | 24 px | Intérieur des cartes |
| xl | 32 px | Entre un titre de section et son contenu |
| 2xl | 48 px | Entre deux blocs d'une section ; marge des sections sur mobile |
| 3xl | 64 à 96 px | Marge haute et basse des sections sur ordinateur |

Grille :

- Contenu centré, largeur maximale **1 200 px**.
- Marges latérales : 20 px sur mobile, 32 px sur tablette, 48 px sur ordinateur.
- 12 colonnes sur ordinateur avec 24 px d'écart, 4 colonnes sur mobile avec 16 px d'écart.
- Cartes en grille : 3 par ligne sur ordinateur, 2 sur tablette, 1 sur mobile.

## Composants

Arrondi unique de **8 px** (12 px pour les grandes cartes et les images), une seule ombre légère, et des transitions de 150 ms. Si tu utilises shadcn/ui, ces réglages passent par ses variables (voir « Variables à copier »).

| Composant | Apparence | Quand l'utiliser |
| --- | --- | --- |
| Bouton principal | Fond accent, texte blanc, hauteur 48 px, marges 24 px, arrondi 8 px | L'action la plus importante de la section, une seule fois |
| Bouton secondaire | Fond blanc, contour #E5E7EB, texte encre | Action alternative à côté du bouton principal |
| Lien | Texte accent, souligné au survol | Navigation dans le texte, « En savoir plus » |
| Carte | Fond blanc ou fond doux, contour 1 px #E5E7EB, arrondi 12 px, intérieur 24 px | Service, produit, article, témoignage |
| Champ de formulaire | Hauteur 48 px, contour #E5E7EB, étiquette au-dessus, aide en texte discret dessous | Contact, inscription, recherche |
| En-tête | Hauteur 72 px, logo à gauche, 5 liens maximum, bouton principal à droite ; menu à tiroir sur mobile | Toutes les pages, fixe en haut au défilement |
| Pied de page | Fond encre, texte blanc à 70 %, 3 ou 4 colonnes de liens, mentions légales | Toutes les pages |

États à prévoir pour tout élément cliquable :

- **Survol** : couleur légèrement plus foncée.
- **Focus clavier** : anneau de 2 px couleur accent, décalé de 2 px.
- **Désactivé** : opacité 50 %, curseur interdit.
- **Erreur** (champs) : contour et message en rouge #B42318, sous le champ.

Ombre unique : `0 1px 2px rgba(17, 24, 39, 0.06), 0 4px 12px rgba(17, 24, 39, 0.06)`, réservée aux cartes survolées et aux menus ouverts.

## Images et icônes

De vraies photos, peu nombreuses et grandes, valent mieux que beaucoup d'images moyennes.

- **Style photo** : lumière naturelle, couleurs douces, pas de photos de banque d'images trop posées (poignées de main, sourires forcés).
- **Formats** : 16:9 pour les grandes images de haut de page, 4:3 pour les cartes, 1:1 pour les portraits. Un même format pour toutes les cartes d'une grille.
- **Poids** : WebP ou AVIF, moins de 200 Ko par image (moins de 400 Ko pour l'image de haut de page), chargement différé sous la ligne de flottaison.
- **Texte sur image** : seulement avec un voile sombre (encre à 40 %) pour garder le contraste.
- **Icônes** : une seule famille, **Lucide** (gratuite, déjà incluse avec shadcn/ui), trait de 1,5 px, taille 20 ou 24 px, couleur encre ou accent.
- **Logo** : une version couleur sur fond clair, une version blanche sur fond sombre, un espace libre autour égal à la hauteur de sa première lettre.
- **Texte alternatif** : obligatoire sur chaque image utile ; vide (`alt=""`) pour une image purement décorative.

## Structure type d'une page

La page d'accueil suit cet ordre, de haut en bas. Les autres pages reprennent l'en-tête, un titre, leur contenu, l'appel à l'action final et le pied de page. Les sections alternent fond blanc et fond doux pour que l'œil sente le changement.

1. **En-tête** : logo, menu, bouton principal.
2. **Haut de page** : une promesse claire en une phrase (H1), une phrase d'explication, un bouton principal et un bouton secondaire, une grande image.
3. **Preuves** : logos de clients, chiffres clés ou note moyenne, sur une seule ligne.
4. **Ce que vous proposez** : 3 cartes (icône, titre, deux lignes de texte).
5. **Comment ça marche** : 3 étapes numérotées.
6. **Témoignages** : 2 ou 3 avis avec nom et photo.
7. **Questions fréquentes** : 4 à 6 questions en accordéon.
8. **Appel à l'action final** : bandeau en couleur accent ou encre, une phrase et un bouton.
9. **Pied de page** : liens, contact, réseaux, mentions légales, politique de confidentialité, gestion des cookies.

Une page doit répondre en 5 secondes à trois questions : qu'est-ce que c'est, pour qui, et que dois-je faire maintenant.

## Responsive et accessibilité

Le site se conçoit d'abord pour le mobile (360 px de large), puis s'élargit. Points de rupture (ceux de Tailwind) :

| Nom | Largeur | Ce qui change |
| --- | --- | --- |
| Mobile | moins de 640 px | Une colonne, menu à tiroir, boutons pleine largeur |
| sm | 640 px | Boutons côte à côte |
| md | 768 px | Cartes sur 2 colonnes |
| lg | 1 024 px | Menu complet, cartes sur 3 colonnes, texte et image côte à côte |
| xl | 1 280 px | Contenu plafonné à 1 200 px et centré |

Accessibilité, le minimum à respecter :

- Contraste du texte d'au moins 4,5:1 (toutes les couleurs de la charte le respectent).
- Zones cliquables d'au moins 44 × 44 px.
- Tout le site utilisable au clavier, avec un focus visible.
- Un seul H1 par page, puis des titres dans l'ordre (H2, H3).
- Une information n'est jamais donnée par la couleur seule (on ajoute une icône ou un mot).
- Les animations sont désactivées si le visiteur a demandé moins de mouvement (`prefers-reduced-motion`).

## Variables à copier

À coller dans `globals.css` d'un projet Next.js avec Tailwind 4 et shadcn/ui. Les noms suivent ceux de shadcn/ui, donc tous ses composants prennent la charte automatiquement.

```css
:root {
  --background: #FFFFFF;
  --foreground: #111827;
  --muted: #F7F7F5;
  --muted-foreground: #4B5563;
  --card: #FFFFFF;
  --card-foreground: #111827;
  --popover: #FFFFFF;
  --popover-foreground: #111827;
  --primary: #2F5D50;
  --primary-foreground: #FFFFFF;
  --secondary: #F7F7F5;
  --secondary-foreground: #111827;
  --accent: #F7F7F5;
  --accent-foreground: #111827;
  --destructive: #B42318;
  --border: #E5E7EB;
  --input: #E5E7EB;
  --ring: #2F5D50;
  --radius: 0.5rem;

  --font-heading: "Fraunces", Georgia, serif;
  --font-sans: "Inter", system-ui, sans-serif;
}

@theme inline {
  --color-background: var(--background);
  --color-foreground: var(--foreground);
  --color-primary: var(--primary);
  --color-primary-foreground: var(--primary-foreground);
  --color-muted: var(--muted);
  --color-muted-foreground: var(--muted-foreground);
  --color-border: var(--border);
  --color-ring: var(--ring);
  --font-heading: var(--font-heading);
  --font-sans: var(--font-sans);
}

h1, h2 { font-family: var(--font-heading); font-weight: 500; }
```

Pour charger les polices dans Next.js, utilise `next/font/google` (`Fraunces` et `Inter`), qui les héberge avec le site sans appel à Google côté visiteur.

## Checklist avant mise en ligne

- [ ] Une seule couleur d'accent utilisée, et seulement pour les actions et les liens
- [ ] Deux polices au maximum, aucun texte courant sous 16 px
- [ ] Un seul bouton principal par section
- [ ] Tous les espacements sont des multiples de 8 px
- [ ] Même arrondi et même ombre partout
- [ ] Page vérifiée à 360 px, 768 px, 1 024 px et 1 440 px de large
- [ ] Images en WebP, moins de 200 Ko, avec texte alternatif
- [ ] Navigation complète au clavier, focus visible
- [ ] Un H1 par page, titres dans l'ordre
- [ ] Mentions légales, politique de confidentialité et gestion des cookies dans le pied de page
- [ ] Score Lighthouse d'au moins 90 en performance et en accessibilité
