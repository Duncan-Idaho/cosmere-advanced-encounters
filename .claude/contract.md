---
contract: 1
delivery: preproduction
merge: auto
close:
  default: agent
central: false
publish:
  commands:
    - run: gh release edit
      label: Publier le brouillon de release préparé par GitHub
---

# Contrat du projet

Ce fichier est importé par le `CLAUDE.md` du dépôt (ligne `@.claude/contract.md`) : toute session ouverte ici le lit.

## Livraison

Une session livre par une **release stable** GitHub, à la méthode de l'amont : PR vers `main`, fusion, puis branche
`release-<version>` et sa PR vers `main` (`validate-release.yml`), dont la fusion lance `release.yml` ; la session
publie ensuite le brouillon, dès que `release.yml` l'a créé :
`gh release edit release-<version> --draft=false --latest`.
La clé `publish` de l'en-tête le prévoit : une fois accordée par l'humain dans la web du gouverneur, la
session publie sans redemander. La commande se lance depuis le clone du dépôt, sans `--repo` ni `-R`.
Sans `--repo`, vérifier avant que `gh repo set-default --view` rend `Duncan-Idaho/cosmere-advanced-encounters`
(jamais l'amont).
Pas de pré-release : `prerelease.yml` reste dans le dépôt comme chez l'amont, mais le fork ne s'en sert plus (lancement
manuel seulement). Rien n'est publié sur foundryvtt.com. Un travail sans effet sur le module construit ne donne pas
de release.

## Validation

`npm run build` et `npm run lint` verts en local, les essais unitaires quand ils existent, puis la CI verte quand il y
en a une. Un changement visible en jeu est essayé dans une instance de test (essais Quench compris) ; ce qui n'a
pas pu l'être est dit dans l'issue. Aucun nom ni texte d'action sous licence dans le dépôt.

## Fusion

La session fusionne elle-même sa PR, sans `--admin`, **après** la CI verte : `gh pr checks <n> --watch`, puis
`gh pr merge <n> --merge`. Pas de `--auto` : `main` n'exige aucune vérification, donc `--auto` fusionnerait sans attendre
la CI. Si la CI échoue, corriger et pousser.

## Fermeture

La session ferme l'issue quand sa PR est fusionnée et la CI verte. Les issues `close:human` restent ouvertes.

## Quand solliciter l'humain

- Décision irréversible ou structurante (format des données, API publique, identifiants).
- Relecture d'une action dont le contenu est sous licence et qu'aucune instance de test ne contient.
- Sinon, décider seul et écrire la décision dans l'issue.

Interdit, sans rien à demander : toute contribution ou tout message (PR, issue, commentaire) vers le dépôt amont
(`posadist-revolution/cosmere-advanced-encounters`). Le fork suit l'amont en lecture seule.

## Modèles

Opus pour une conception ou un arbitrage délicat ; Sonnet pour le travail courant.
