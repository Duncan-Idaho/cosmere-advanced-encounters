---
contract: 1
delivery: preproduction
merge: auto
close:
  default: agent
central: false
---

# Contrat du projet

Ce fichier est importé par le `CLAUDE.md` du dépôt (ligne `@.claude/contract.md`) : toute session ouverte ici le lit.

## Livraison

Une session livre jusqu'à la préproduction : PR vers `main`, fusion, et au besoin une **pré-release** GitHub (branche
`release-<version>`, workflow `prerelease.yml`). Une release stable n'est publiée que sur demande de l'humain. Rien
n'est publié sur foundryvtt.com.

## Validation

`npm run build` et `npm run lint` verts en local, les essais unitaires quand ils existent, puis la CI verte quand il y
en a une. Un changement visible en jeu est essayé dans une instance de l'atelier (essais Quench compris) ; ce qui n'a
pas pu l'être est dit dans l'issue. Aucun nom ni texte d'action sous licence dans le dépôt.

## Fusion

La session fusionne sa PR par `gh pr merge --auto` ; si GitHub refuse `--auto`, elle attend la CI
(`gh pr checks --watch`) puis fusionne, sans `--admin`.

## Fermeture

La session ferme l'issue quand sa PR est fusionnée et la CI verte. Les issues `close:human` restent ouvertes.

## Quand solliciter l'humain

- Décision irréversible ou structurante (format des données, API publique, identifiants), release stable.
- Relecture d'une action dont le contenu est sous licence et qu'aucune instance de l'atelier ne contient.
- Sinon, décider seul et écrire la décision dans l'issue.

Interdit, sans rien à demander : toute contribution ou tout message (PR, issue, commentaire) vers le dépôt amont
(`posadist-revolution/cosmere-advanced-encounters`). Le fork suit l'amont en lecture seule.

## Modèles

Opus pour une conception ou un arbitrage délicat ; Sonnet pour le travail courant.
