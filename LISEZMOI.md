# Mon Plan 3D : comment lancer la construction

Ce dossier contient tout ce qu'il faut à Claude pour construire l'application. Elle est privée : elle tourne sur ton ordinateur, sans compte ni mise en ligne.

## Contenu

| Fichier | À quoi il sert |
|---|---|
| `CLAUDE.md` | Règles du projet, lues automatiquement par Claude Code |
| `docs/SPEC.md` | Ce que l'application doit faire |
| `docs/DONNEES.md` | Format des données, calculs, import de produits |
| `docs/INTERFACE.md` | Écrans, outils, raccourcis |
| `docs/ETAPES.md` | Les 7 étapes de construction, avec les tests à réussir |
| `fixtures/appartement-test.json` | Appartement fictif pour vérifier les calculs |

## Démarrer

1. Installe [Node.js](https://nodejs.org) (version 22 ou plus) et Claude Code.
2. Décompresse ce dossier où tu veux, puis ouvre un terminal dedans.
3. Lance `claude`.
4. Colle ce premier message :

> Lis CLAUDE.md et tous les fichiers de docs/. Dis-moi en quelques lignes ce que tu as compris et signale toute contradiction. Ensuite, réalise uniquement l'étape 1 de docs/ETAPES.md, lance les tests, et explique-moi comment essayer le résultat.

5. Essaie le résultat. Si quelque chose ne va pas, décris ce que tu vois.
6. Quand l'étape te convient, colle :

> L'étape est validée. Coche-la dans docs/ETAPES.md, fais un commit, puis réalise uniquement l'étape suivante.

Avance une étape à la fois : une erreur se corrige bien plus facilement tout de suite que trois étapes plus loin.

## À préparer pour l'étape 2

- Une image de ton plan (PNG ou JPG ; pour un PDF, fais une capture d'écran).
- Au moins une longueur réelle sûre, par exemple un mur mesuré au mètre. Elle sert à mettre tout le plan à l'échelle.

## Lancer avec Docker (sans installer Node.js)

Il faut Docker avec Docker Compose. Dans le dossier du projet :

```
mkdir -p data
docker compose up -d --build
```

Ouvre ensuite http://127.0.0.1:8080. L'application reste privée : elle n'est joignable que depuis cet ordinateur, jamais depuis le réseau.

- Arrêter : `docker compose down`
- Mettre à jour après une modification du code : `docker compose up -d --build`
- Voir les messages du serveur : `docker compose logs -f`

Le conteneur redémarre tout seul avec l'ordinateur tant que tu ne l'as pas arrêté. Les projets sont enregistrés dans le même dossier `data/` qu'avec `npm run dev`.

**Après une mise à jour du code**, le conteneur garde l'ancienne version tant qu'il n'est pas reconstruit : relance `docker compose up -d --build`, puis recharge la page dans le navigateur (Ctrl+R). Si un onglet était resté ouvert pendant la mise à jour, l'application te propose elle-même de recharger.

Pour savoir quelle version tourne : `docker compose images` donne la date de construction de l'image ; elle doit être plus récente que ta dernière mise à jour du code.

## Mon plan en image n'apparaît pas en 3D

C'est normal : l'application ne lit pas les murs dans une image. L'image sert de modèle à décalquer. Importe-la (panneau de droite), mets-la à l'échelle avec deux points dont tu connais la distance, puis trace les murs par-dessus avec l'outil **Mur** (touche M). La 3D, les surfaces et le budget se construisent à partir de ces murs.

## Où sont mes projets ?

Dans le dossier `data/`. Pour les sauvegarder, copie ce dossier. Il n'est jamais envoyé sur Git.
