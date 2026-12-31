# Cosmere Advanced Encounters (fork)

Fork de `posadist-revolution/cosmere-advanced-encounters` (MIT), module Foundry VTT du système Cosmere RPG. Même
identifiant de module (`cosmere-advanced-encounters`) : le fork s'installe par son manifeste **à la place** de
l'original, et garde ses drapeaux. But du fork : corriger au minimum le déplacement ajouté par une action.
Le suivi du travail est dans les issues de ce dépôt.

@.claude/contract.md

## Versions visées

| Dépendance | Version | Source |
| --- | --- | --- |
| Foundry VTT | 13.351 (travail) ; 14.371 (vérifiée) | code non public : pas de lien |
| Système `cosmere-rpg` | 3.2.1 (minimum déclaré 3.0.0) ; contenu officiel : Stormlight Handbook 3.1.1 (jamais la 3.1.0, qui casse sous Windows) | `the-metalworks/cosmere-rpg`, tag `release-3.2.1` |
| Socle `cosmere-enhanced-system` | 1.1.0 minimum, exigé par `module.json`, sans repli (pas de `verified` : Foundry 13 avertit alors à tort quand la version convient) ; le banc joue la dernière release, servie par l'instance | `Duncan-Idaho/cosmere-enhanced-system`, tag `v1.1.0` |
| Cosmere Advanced Cards (banc `cards`) | 0.9.1 (tag `v0.9.1`, pré-version de sa 1.0 ; les 0.5.x sont en conflit avec le socle) | `Duncan-Idaho/cosmere-advanced-cards`, release |
| Amont | 1.3.1 | `posadist-revolution/cosmere-advanced-encounters`, tag `release-1.3.1` (lecture seule) |

Le banc vise la **dernière release** de chaque module de Duncan-Idaho dont ce module dépend (aujourd'hui Cosmere
Advanced Cards ; constante `CARDS` de `tests/e2e/dependances.ts`, tag et somme SHA-256 : le tag n'a pas toujours le
préfixe `v`). Quand l'un d'eux publie, une issue de ce dépôt aligne le banc, le rejoue et publie si le code a dû
changer.

Lire le code d'une dépendance à son tag (clone en lecture seule hors du dépôt), jamais sa branche principale. Ces
versions sont tenues à jour par des issues de ce dépôt.

## Connaissances nouvelles

Ce qui servirait au-delà de ce module (Foundry, système, modules tiers) se fait savoir aussitôt par l'outil `remonter`
du gouverneur (skill `remontee`) : un sujet par appel, compréhensible seul.

## Bancs

Kit de banc copié tel quel dans `tests/e2e/kit/` (version dans `tests/e2e/kit/VERSION`) ; on ne le modifie pas ici :
un écart se signale par l'outil `remonter`, et une nouvelle copie arrive par une issue de ce dépôt.

Les essais e2e passent par le **service de bancs** du poste : il tient la file d'attente, lance une instance Foundry
prête (système, modules publiés de référence, contenu premium déjà en cache, monde ouvert), la suit et la nettoie. Le
banc ne lance jamais Foundry lui-même. Sans service : « banc en jeu non disponible », et rien d'autre (pas de repli).

### Quand un essai e2e est justifié

Un essai e2e coûte une place (un Foundry et un navigateur, 0,5 à 1,5 Go) et des secondes par geste. Il est justifié
seulement pour le **geste réel** : ce que l'utilisateur fait dans l'interface (clic, glisser, menu, fiche), et ce que
seul un vrai client Foundry montre (rendu, sockets entre MJ et joueur). Le reste :

- logique pure (calculs, règles, transformation de données) : **Vitest** ;
- comportement dans Foundry sans geste (hooks, documents, API du module) : **Quench**, lancé une fois depuis le banc.

### Mise en place dans ce module

Environnement de l'utilisateur Windows (jamais dans le dépôt) : `FOUNDRY_BANCS_JETON`, seul requis ; adresse
`127.0.0.1:47300`, sauf `FOUNDRY_BANCS_URL` ou `FOUNDRY_BANCS_PORT`.

- `playwright.config.ts` : `workers: 1`, reporter du kit (`tests/e2e/kit/reporter.mjs`), traces gardées en échec.
- `tests/e2e/global-setup.ts` : `miseEnPlace` du kit. Liens : `build/` (le module construit, qui remplace la release
  servie), Quench 0.10.0 et, pour la variante cards, Cosmere Advanced Cards (téléchargés une fois dans `.cache/`, somme
  SHA256 vérifiée : `tests/e2e/dependances.ts`), et le module d'essai `tests/e2e/test-module` (`cae-e2e-fixtures`).
  Modules activés : ceux-là, le socle (servi par l'instance à sa dernière release : nommé, jamais lié ; la version jouée
  est dans la sortie du banc) et les quatre modules de règles (`CONTENT_MODULES`), copiés par le service depuis son
  cache. Joueur `Joueur démo` ; le monde est préparé par `seedWorld` (`tests/e2e/seed.ts`).
- `tests/e2e/fixtures.ts` : `creerFixtures` du kit (MJ puis joueur, avec le canevas, une fois par worker), lues par les
  essais sous les noms `gmSession` et `playerSession`. Le lot Quench (`quench.spec.ts`) passe par la session MJ du
  worker.
- Marque : les aides et les essais posent `MARK` (`tests/e2e/constants.ts`, `flags.world.banc`) sur chaque acteur,
  jeton et objet qu'ils créent ; la remise à zéro du kit les supprime après chaque essai, ferme les combats et appelle
  `api.remiseAZero()` du module d'essai (attentes en cours, et vue de la scène : position et zoom).
- `parity.spec.ts` compare chaque tour au relevé de la 1.3.1.20 (`parity.json`) ; `alone.spec.ts` démarre le module sans le
  module d'essai, qui peut masquer une panne au démarrage.
- `no-gm.spec.ts` joue sans MJ : sa page quitte le monde, un second joueur vérifie qu'il n'y a qu'une écriture.
- **Canevas sur la carte graphique** (`launchOptions` de `playwright.config.ts`, ANGLE/Direct3D 11) : sans elle,
  Chromium sans écran dessine le canevas en logiciel (7 images/s) et la page saturée ralentit chaque geste (un
  `evaluate` 142 ms au lieu de 1 ms, un clic 1,7 s au lieu de 0,34 s). C'est ce qui faisait durer le banc plus d'une
  heure ; il tient maintenant en quelques minutes.
- Attente d'état : le module d'essai suit les gestionnaires de hooks asynchrones de chaque client ; `settled(gm, joueur)`
  (`tests/e2e/foundry.ts`) attend qu'ils aient fini, avant de vérifier que « rien ne se passe » (`settledWithin` : borné,
  dans une boucle qui répond aux dialogues). Un délai du module mesuré par `Date.now()` (fenêtre de fin de tour) passe
  par `api.advanceClock(ms)` du module d'essai, sans attente. Infobulles : `hoverTooltip` refait le survol jusqu'au
  texte attendu. Seules attentes fixes restantes, commentées : le double-clic du tracker (un minuteur de la page posé
  après celui du module) et le pas de la boucle des dialogues.
- Une course que la lenteur cachait se corrige par une attente d'état, jamais par une pause.
- Banc en deux moitiés (`npm run test:e2e:parallele`, `scripts/banc-parallele.mjs`, `--shard`) : chaque moitié réserve
  sa place, les deux places du poste sont prises pendant ce temps. Pour le banc complet avant une PR, quand le poste
  est libre ; `npm run test:e2e` reste le banc d'une seule place.
- Configurations : `playwright.config.ts` (banc complet), `playwright.cards.config.ts` (avec Cosmere Advanced Cards,
  banc à part) et `playwright.v14.config.ts` (Foundry 14, système porté et modules de règles fournis par le
  service) passent par le service. Seul `playwright.release.config.ts` garde son
  instance, par le lanceur de `tests/e2e/lanceur/` (copie, à ne pas modifier ici) : installation depuis l'écran de
  configuration d'une instance neuve, dossier de l'instance lu sur le disque. Le lanceur demande `FOUNDRY_TEST_ROOT`
  (racine des instances, copie de Foundry et licence) et `FOUNDRY_TEST_PROTECTED` (dossiers où rien ne s'écrit).

### Cycle de vie d'un banc

- **Lancement** (une fois) : `global-setup` demande une place au service et attend son tour (rang affiché) ; le service
  lance l'instance ; le bail est renouvelé toutes les 15 s tant que le banc tourne ; le navigateur ne s'ouvre qu'une
  fois l'instance prête ; modules activés, joueurs créés, monde préparé. À la fin, même en échec, le teardown libère
  le banc. Un banc tué sans teardown : le bail expire seul après 60 s et le service arrête l'instance.
- **Worker** (une fois) : `mj` puis `joueur` se connectent, chacun dans son contexte de navigateur. Jamais une
  connexion par essai.
- **Essai** : utilise `mj.page` et `joueur.page`, marque ce qu'il crée, puis la remise à zéro passe.

### Remise à zéro par l'API

Entre deux essais, le monde revient à l'état laissé par `preparer`, par l'API, sans reconnexion ni rechargement (sauf
si l'essai porte justement sur eux) :

- chaque document créé par un essai porte sa marque : `Actor.create(marquer({ name, type }, marque))` (drapeau
  `flags.world.banc`) ; jetons et objets embarqués aussi ;
- après chaque essai, la fixture automatique, dans **chaque session ouverte**, ferme les fenêtres, appelle
  `game.modules.get(<module d'essai>).api.remiseAZero()` si le module d'essai l'expose (état propre au module : ce
  qu'il garde hors des documents) et vide les notifications ; chez le MJ, elle supprime aussi tous les documents
  marqués et ferme tous les combats (`toutSupprimer`, par défaut `['combats']`). `remiseAZero()` tourne donc aussi
  chez le joueur : elle n'y écrit ni document ni réglage du monde ;
- un réglage changé par l'essai passe par `reglages.poser('mon-module.cle', valeur)` : remis à sa valeur d'avant.

```js
import { test, expect, marquer } from './fixtures.mjs';

test('la fiche affiche le bouton', async ({ mj, joueur, marque, reglages }) => {
  await reglages.poser('mon-module.mode', 'complet');
  await mj.page.evaluate(async (donnees) => {
    await Actor.create(donnees);
  }, marquer({ name: 'Héros', type: 'character' }, marque));
  // ... le geste réel, chez le joueur
});
```

Dans un module en TypeScript, `fixtures.d.mts` (même dossier) type `creerFixtures` : `mj`, `joueur`, `marque`,
`reglages` s'utilisent sans retypage.

La marque ne sert qu'à la **présence** : la remise à zéro supprime tout document qui en porte une. Quand les documents
sont créés dans des aides qui tournent dans la page, une marque constante suffit ; la marque propre à l'essai
(`marque`) n'est utile que pour distinguer des essais.

### Jamais d'attente fixe

Pas de `waitForTimeout` ni de `sleep` : une attente fixe est trop courte sur un poste chargé et trop longue le reste
du temps. On attend un **état** : assertion qui réessaie (`expect(...).toBeVisible()`), `page.waitForFunction`,
`expect.poll`.

### Essais en série dans un monde

Un banc = un monde = `workers: 1`. Les essais d'un banc ne dépendent pas de leur ordre : chacun part de l'état
préparé. Pour aller plus vite, on ne multiplie pas les workers : on retire de l'e2e ce qui n'est pas un geste réel.

### Pendant le travail et avant la PR

- Pendant le travail : un sous-ensemble, `npx playwright test --grep "<motif>"` (quelques essais, quelques minutes).
- Avant la PR : le **banc complet, en arrière-plan** (la session n'attend pas au premier plan : un outil shell
  s'arrête au bout de 10 min) ; on suit son avancement par le service, puis on lit le résultat.
- Le service sert dans l'ordre d'arrivée, 2 places par défaut : un banc peut attendre son tour.

### Suivi par l'API

Pendant qu'il tourne, le banc envoie son avancement (le reporter du kit). Avec le jeton en en-tête
`Authorization: Bearer <jeton>` :

- `GET /suivi/encours` : bancs en cours, essais faits sur le total, échecs ;
- `GET /suivi/<nom>` : un banc (son nom est affiché par la mise en place) ;
- `GET /suivi/termines` : derniers bancs finis, avec leur résultat ;
- `GET /etat` : places, file d'attente, mémoire.

### Échecs

- Traces Playwright conservées pour chaque essai en échec (`trace: 'retain-on-failure'`) dans `test-results/` :
  `npx playwright show-trace test-results/<essai>/trace.zip`.
- « banc en jeu non disponible » : variables absentes, jeton refusé ou service arrêté ; rien à corriger dans le
  module.
- « modules toujours inactifs » : dépendance absente du manifeste ou compatibilité de Foundry.

## Fork et amont

- **Rien ne s'écrit dans le dépôt amont** : aucune PR, issue, commentaire, message, push ni label vers l'amont
  (décision de l'humain du 2026-12-13). Le fork suit l'amont en lecture seule. Sans
  dépôt désigné, `gh` vise l'amont dès qu'un remote s'appelle `upstream`, ou dans un clone fait par `gh repo clone`
  (qui ajoute ce remote et en fait le dépôt par défaut). Dans un clone neuf :
  - cloner par `git clone`, **jamais** `gh repo clone` ;
  - remote de l'amont nommé `upstream-readonly`, sans push :
    `git remote add upstream-readonly https://github.com/posadist-revolution/cosmere-advanced-encounters.git`, puis
    `git remote set-url --push upstream-readonly DESACTIVE-pas-de-push-vers-l-amont` ;
  - `gh repo set-default Duncan-Idaho/cosmere-advanced-encounters`, et vérifier `gh repo set-default --view` ;
  - passer `--repo Duncan-Idaho/cosmere-advanced-encounters` à toute commande `gh` qui écrit, sauf la publication du
    brouillon (`gh release edit`, voir le contrat) : l'accord de publication la refuse avec `--repo` ou `-R` ;
    `gh repo set-default --view`, vérifié juste avant, garantit alors le dépôt.
- Une release amont se reporte par une issue de ce dépôt (fusion de `upstream-readonly/main`, essai, release).
- Les règles des états sont au socle (`src/module/enhanced-system.ts` y donne accès) : ce module n'a ni liste d'états, ni
  règle de fin, ni message d'état. Son travail de tour s'inscrit dans la file du socle (`src/module/turns.ts`), chez le MJ
  actif. Ce qu'un changement d'état fait au décompte (`src/module/state-changes.ts`) s'écrit chez le MJ actif ; sans lui,
  chez l'auteur du geste.
- Garder l'écart avec l'amont **petit** et **séparé** : le mécanisme (registre, recherche, popup) dans ses propres
  fichiers, la liste intégrée dans un autre ; les fichiers propres au fork (`CLAUDE.md`, `.claude/`, sections du
  README, URL du manifeste) restent à part du texte repris de l'amont.
- Rien ne se publie sur foundryvtt.com : `publish.yml` (amont) ne se lance pas ; l'identifiant y appartient à l'amont.
- Versions du fork : `1.3.1.1`, `1.3.1.2`… (au-dessus de l'amont installé), puis `2.0.0` et la suite. Branches de release `release-<version>`,
  comme l'amont (`validate-release.yml`, `release.yml`) : version dans `src/module.json`, `package.json`,
  `package-lock.json` et l'URL `download` (`node scripts/version-change.js` les règle depuis le nom de la branche), et
  notes de la version dans `src/patch-notes.md` (`src/release-notes.md` quand `release.yml` juge la release majeure ou
  mineure). Le titre de la PR devient le nom de la release, créée en brouillon puis publiée « latest » (voir le
  contrat). Pas de pré-release : le fork ne lance `prerelease.yml`
  qu'à la main (`workflow_dispatch`).

## Contenu sous licence

- Aucun nom, texte ou description d'action du contenu Stormlight, Mistborn ou du système dans le dépôt, une issue ou
  un message. Les listes intégrées restantes (actions déclenchées qui gardent leur coût, frappe payée par la réaction)
  sont indexées par une empreinte SHA-256 de l'identifiant : ni identifiant en clair, ni texte. La liste des
  déplacements est passée au socle en 2.0 ; son outil d'audit, retiré avec elle, reste au tag `release-1.3.1.20`.
- Relevés, rapports d'audit et correspondances empreinte → nom : hors dépôt
  (dossier de travail de la machine).

## Développement

```
npm ci             # lance aussi le build (postinstall)
npm run build      # le module, dans build/
npm run lint
npm test           # essais unitaires (Vitest, tests/unit/), sans Foundry
npm run test:e2e   # banc en jeu par le service de bancs (tests/e2e/ : Playwright et lot Quench), sur le poste, hors CI
npm run test:e2e:cards   # avec Cosmere Advanced Cards (cards.spec.ts), par le service
npm run test:e2e:baseline   # rejoue la 1.3.1.20 et réécrit tests/e2e/parity.json, quand les scénarios changent
npm run test:e2e:parallele   # le banc en deux moitiés, sur les deux places du service (environ deux fois plus vite)
npm run test:e2e:v14   # Foundry 14 par le service : système porté et modules de règles
MANIFEST_URL=… npm run test:release   # installation d'une release par l'URL de son manifeste
```

- Rollup, TypeScript ; entrée `src/index.ts` ; `src/module.json`, gabarits et `lang/` copiés dans `build/`.
- Essais en jeu : Quench (`src/module/tests/`, `@ethaks/fvtt-quench`), dans une instance de test seulement, avec `build/`
  lié (le module lié remplace la publication amont du même identifiant) ; le module Quench doit y être actif.
- **Jamais** `npm run link` (`scripts/link-foundry.js`) : il vise les données Foundry de l'humain.
- Banc `tests/e2e/` : par le service de bancs (voir « Bancs »). Avant une release, tout rejouer sur `main` à jour.
- Système cible : **Cosmere RPG 3** (décision de l'humain du 2026-12-10), déclaré `minimum` 3.0.0 dans
  `module.json` ; la 2.x n'est plus déclarée ni essayée.

## Méthode d'essai

Les règles de ce module pour les bancs d'essai, les défauts rapportés par l'humain et les recettes :

- Une fonction visible en jeu a au moins un essai qui fait le geste du joueur : vraie souris ou vrai clavier de
  Playwright, depuis l'interface, en traversant les dialogues du système, sur du contenu réel, en MJ et en joueur.
- Un correctif commence par un essai qui échoue. « Non reproduit » n'est pas une conclusion : demander le cas exact à
  l'humain (source, clavier, réglages).
- Le défaut d'un autre module (système, Argon, HUD) ne se contourne pas ici : dire la cause, proposer la correction
  ailleurs.
- Les modules de règles viennent du cache du service de bancs (dernière version, rafraîchie chaque jour) ; rien de
  leur contenu n'entre dans le dépôt.
- Une demande se reformule et se fait valider avant de coder ; une recette reçoit un tableau « attendu / livré ».
- Une leçon apprise ici qui vaut ailleurs se signale par l'outil `remonter`.
