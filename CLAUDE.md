# Mon Plan 3D

Application web personnelle : retracer le plan 2D d'un logement, le voir en 3D, casser ou ajouter des murs, le meubler, et suivre le coût total (meubles + travaux).

Un seul utilisateur, en local, sur ordinateur. Il n'est pas forcément développeur : explique tes résultats en français simple et dis toujours comment les essayer.

## Documents à lire

- `docs/SPEC.md` : périmètre et comportements attendus
- `docs/DONNEES.md` : schéma, géométrie, coûts, import (fait autorité sur les calculs)
- `docs/INTERFACE.md` : écrans et interactions
- `docs/ETAPES.md` : ordre de construction et critères de validation

Si deux documents se contredisent, demande. Ne choisis pas en silence.

## Façon de travailler

- Une seule étape de `docs/ETAPES.md` à la fois. N'anticipe pas les suivantes.
- Une étape est finie quand ses critères sont vérifiés et que `npm run check` passe.
- Pour tout ce qui se voit, ouvre l'application et regarde le résultat avant de dire que c'est fini.
- Ne modifie jamais une valeur attendue pour faire passer un test. Si elle te semble fausse, montre le calcul et demande.
- Tout changement du schéma se fait avec une migration et une mise à jour de `docs/DONNEES.md`.

## Pile technique

- TypeScript strict, React, Vite
- 3D : `three`, `@react-three/fiber`, `@react-three/drei`
- 2D : SVG rendu par React, sans bibliothèque de canvas
- État : `zustand` ; annuler/rétablir : `zundo`
- Validation : `zod`
- Serveur local : `hono` avec `@hono/node-server` ; lecture HTML : `cheerio`
- Tests : `vitest`, et `@playwright/test` pour les parcours

Versions publiées au 15/12/2026, comme repère : three 0.187, fiber 9.8, drei 10.7, react 19.3, vite 8.4, zustand 5.1, zundo 2.3, zod 4.6, hono 5.0, vitest 5.1, typescript 7.0. Attention : fiber 9.8 exige React `>=19 <19.4`. Vérifie les compatibilités à l'installation et garde le fichier de verrouillage. Si TypeScript 7 bloque un outil, prends la dernière version 5 ou 6 compatible et dis-le.

**Choix fait à l'étape 1 :** TypeScript 6.0.3. typescript-eslint 8.76 refuse TypeScript 7.0 (« typescript-eslint does not support TS 7.0 »).

**Ajout à l'étape 16 (accepté par l'utilisateur) :** `tesseract.js` 7.0 et `@tesseract.js-data/fra` 1.0, en dépendances de compilation, pour lire les noms des pièces sur l'image. Moteur et données sont servis par l'application (`/ocr/`), jamais depuis un CDN.

N'ajoute pas d'autre dépendance sans expliquer pourquoi.

## Structure

```
src/
  core/        logique pure, sans React ni three : schema, geometry, rooms, costs
  store/       état zustand, actions, historique
  plan2d/      éditeur SVG
  view3d/      scène 3D
  panels/      catalogue, propriétés, budget
server/        API locale : projets, images, import de produit
data/          projets de l'utilisateur (ignoré par Git)
fixtures/      données de test
```

## Commandes à fournir

- `npm run dev` : lance l'interface et le serveur local ensemble
- `npm run check` : types, lint et tests unitaires
- `npm run test:e2e` : parcours Playwright

## Règles non négociables

1. **Une seule source de vérité.** Le projet JSON. Les vues 2D et 3D et le budget en sont dérivés ; aucune ne stocke sa propre géométrie.
2. **Longueurs en millimètres entiers, argent en centimes entiers.** Conversion uniquement à l'affichage.
3. **`src/core/` reste pur et testé.** Ni React, ni three, ni réseau.
4. **Démolir n'est pas supprimer.** Démolir change le statut du mur et garde sa trace ; supprimer corrige une erreur de dessin.
5. **Un prix inconnu vaut `null`, jamais 0.** Le budget signale qu'il est incomplet. N'invente jamais un prix.
6. **Avertissement mur porteur.** Démolir un mur « porteur » ou « inconnu » affiche l'avertissement de `docs/SPEC.md`. L'application ne dit jamais qu'un mur est sans risque.
7. **Privé.** Le serveur n'écoute que sur `127.0.0.1`. Ni télémétrie, ni compte, ni ressource chargée depuis un CDN. La seule sortie réseau est l'import d'un produit demandé par l'utilisateur.
8. **Import un produit à la fois.** Jamais d'aspiration de catalogue ni de contournement d'un blocage ou d'un CAPTCHA. Si la page refuse, ouvre le formulaire manuel.
9. **Interface originale.** HomeByMe et Kazaplan servent de référence pour les fonctions, pas pour le code, les modèles 3D, les textures, les logos ou le graphisme.

## Conventions

- Interface en français ; code et noms de variables en anglais.
- Formats : `1 234,50 €`, `12,35 m²`, longueurs saisies en cm ou en m selon le réglage.
- Commits courts, au moins un par étape.
