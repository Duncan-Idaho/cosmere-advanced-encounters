# Cosmere Advanced Encounters (fork)

Fork de `posadist-revolution/cosmere-advanced-encounters` (MIT), module Foundry VTT du système Cosmere RPG. Même
identifiant de module (`cosmere-advanced-encounters`) : le fork s'installe par son manifeste **à la place** de
l'original, et garde ses drapeaux. But du fork : corriger au minimum le déplacement ajouté par une action.
Cadrage et décisions de l'humain : Duncan-Idaho/foundry-atelier#49. Le suivi du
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

- **Rien ne s'écrit dans le dépôt amont** : aucune PR, issue, commentaire, message, push ni label vers l'amont
  (décision de l'humain du 2026-12-13, foundry-atelier#68). Le fork suit l'amont en lecture seule. Sans
  dépôt désigné, `gh` vise l'amont dès qu'un remote s'appelle `upstream`, ou dans un clone fait par `gh repo clone`
  (qui ajoute ce remote et en fait le dépôt par défaut). Dans un clone neuf :
  - cloner par `git clone`, **jamais** `gh repo clone` ;
  - remote de l'amont nommé `upstream-readonly`, sans push :
    `git remote add upstream-readonly https://github.com/posadist-revolution/cosmere-advanced-encounters.git`, puis
    `git remote set-url --push upstream-readonly DESACTIVE-pas-de-push-vers-l-amont` ;
  - `gh repo set-default Duncan-Idaho/cosmere-advanced-encounters`, et vérifier `gh repo set-default --view` ;
  - passer `--repo Duncan-Idaho/cosmere-advanced-encounters` à toute commande `gh` qui écrit.
- Une release amont se reporte par une issue de ce dépôt (fusion de `upstream-readonly/main`, essai, pré-release).
- Garder l'écart avec l'amont **petit** et **séparé** : le mécanisme (registre, recherche, popup) dans ses propres
  fichiers, la liste intégrée dans un autre ; les fichiers propres au fork (`CLAUDE.md`, `.claude/`, sections du
  README, URL du manifeste) restent à part du texte repris de l'amont.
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
npm run test:e2e   # banc en jeu (tests/e2e/ : Playwright et lot Quench), sur le poste seulement, hors CI
npm run test:e2e:v14   # le même sur Foundry 14 : système 3.1.2 au manifeste ouvert, sans les modules de règles
MANIFEST_URL=… npm run test:release   # installation d'une pré-release par l'URL de son manifeste
```

- Rollup, TypeScript ; entrée `src/index.ts` ; `src/module.json`, gabarits et `lang/` copiés dans `build/`.
- Essais en jeu : Quench (`src/module/tests/`, `@ethaks/fvtt-quench`), dans une instance de l'atelier seulement :
  `pwsh -File <atelier>/scripts/instance.ps1 lancer -Nom cae -Module <ce clone>\build` (le module lié remplace la
  référence amont du même identifiant). Le module Quench doit être actif dans l'instance.
- **Jamais** `npm run link` (`scripts/link-foundry.js`) : il vise les données Foundry de l'humain.
- Banc `tests/e2e/` : instance neuve à chaque lancement (`cae-e2e-<empreinte du dossier>`), modules de règles
  téléchargés depuis la source, arrêt par pid. Avant une pré-release, tout rejouer sur `main` à jour.
- Système cible : **Cosmere RPG 3** (décision de l'humain du 2026-12-10), déclaré `minimum` 3.0.0 dans
  `module.json` ; la 2.x n'est plus déclarée ni essayée.

## Méthode d'essai

Avant d'écrire des bancs d'essai, de corriger un défaut rapporté par l'humain ou de préparer une recette, lire
`C:\Users\edoua\gw\cache\foundry-atelier\notes\methode-essais.md` (copie en lecture seule de la note de l'atelier, à ne
pas modifier). Les points **[H]** s'imposent à ce module. En bref :

- Une fonction visible en jeu a au moins un essai qui fait le geste du joueur : vraie souris ou vrai clavier de
  Playwright, depuis l'interface, en traversant les dialogues du système, sur du contenu réel, en MJ et en joueur.
- Un correctif commence par un essai qui échoue. « Non reproduit » n'est pas une conclusion : demander le cas exact à
  l'humain (source, clavier, réglages).
- Le défaut d'un autre module (système, Argon, HUD) ne se contourne pas ici : dire la cause, proposer la correction
  ailleurs.
- Les modules de règles se téléchargent depuis la source à chaque mise en place d'une instance ; rien de leur contenu
  n'entre dans le dépôt.
- Une demande se reformule et se fait valider avant de coder ; une recette reçoit un tableau « attendu / livré ».
- Si la note se trompe ou s'il manque une leçon apprise ici, le signaler à l'humain dans l'issue en cours.
