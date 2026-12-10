# Cosmere Advanced Encounters (fork)

Fork de `posadist-revolution/cosmere-advanced-encounters` (MIT), module Foundry VTT du système Cosmere RPG. Même
identifiant de module (`cosmere-advanced-encounters`) : le fork s'installe par son manifeste **à la place** de
l'original, et garde ses drapeaux. But du fork : corriger au minimum le déplacement ajouté par une action, puis
proposer la correction en amont. Cadrage et décisions de l'humain : Duncan-Idaho/foundry-atelier#49. Le suivi du
travail est dans les issues de ce dépôt.

@.claude/contract.md

## Atelier Foundry

Avant de travailler, lire le `CLAUDE.md` de l'atelier commun, puis ce qu'il indique (manifeste `references.json`,
notes `notes/*.md`). Le clone de l'atelier n'a aucun fichier extrait : on le lit dans `origin/main`, par Git, sans
rien y écrire (ni `checkout`, ni `pull`, ni `worktree`).

```
git -C C:\Users\edoua\gw\projects\foundry-atelier\repo fetch origin
git -C C:\Users\edoua\gw\projects\foundry-atelier\repo show origin/main:CLAUDE.md
```

Les autres fichiers se lisent de même (`show origin/main:references.json`, `show origin/main:notes/argon.md`).
Si `fetch` échoue, lire quand même `origin/main` et le signaler : il peut être en retard.

Une connaissance nouvelle sur Foundry, Argon ou le système Cosmere : la signaler par une issue dans
`Duncan-Idaho/foundry-atelier`.

## Fork et amont

- Remote `upstream` : `https://github.com/posadist-revolution/cosmere-advanced-encounters.git` (à ajouter dans un
  clone neuf : `git remote add upstream …`). Une release amont se reporte par une issue de ce dépôt (fusion de
  `upstream/main`, essai, pré-release).
- Garder l'écart avec l'amont **petit** et **séparé** : le mécanisme (registre, recherche, popup) dans ses propres
  fichiers, la liste intégrée dans un autre ; les fichiers propres au fork (`CLAUDE.md`, `.claude/`, section du
  README, URL du manifeste) ne vont jamais dans une PR amont. Une PR amont part d'une branche sur `upstream/main` et ne
  porte que ce que les auteurs ont accepté ; elle se propose seulement sur décision de l'humain.
- Rien ne se publie sur foundryvtt.com : `publish.yml` (amont) ne se lance pas ; l'identifiant y appartient à l'amont.
- Versions du fork : `1.3.1.1`, `1.3.1.2`… (au-dessus de l'amont installé). Branches de release `release-<version>`,
  comme l'amont (`release.yml`, `prerelease.yml`, `validate-release.yml`).

## Contenu sous licence

- Aucun nom, texte ou description d'action du contenu Stormlight, Mistborn ou du système dans le dépôt, une issue ou
  un message. La liste intégrée des déplacements est indexée par l'empreinte
  `sha256("cosmere-advanced-encounters/movement:" + item.system.id)` (décision du 2026-12-10, foundry-atelier#49) :
  ni identifiant en clair, ni texte. Le registre ouvert aux autres modules prend l'identifiant en clair (leur contenu).
- Relevés, rapports d'audit et correspondances empreinte → nom : hors dépôt
  (`C:\Users\edoua\gw\cache\analyse-deplacement-48\` pour le relevé d'origine).

## Développement

```
npm ci             # lance aussi le build (postinstall)
npm run build      # le module, dans build/
npm run lint
npm test           # essais unitaires (Vitest, tests/unit/), sans Foundry
npm run audit:movement -- <données>…   # actions à relire (voir README) ; à la main, quand le contenu change
```

- Rollup, TypeScript ; entrée `src/index.ts` ; `src/module.json`, gabarits et `lang/` copiés dans `build/`.
- Essais en jeu : Quench (`src/module/tests/`, `@ethaks/fvtt-quench`), dans une instance de l'atelier seulement :
  `pwsh -File <atelier>/scripts/instance.ps1 lancer -Nom cae -Module <ce clone>\build` (le module lié remplace la
  référence amont du même identifiant). Le module Quench doit être actif dans l'instance.
- **Jamais** `npm run link` (`scripts/link-foundry.js`) : il vise les données Foundry de l'humain.
