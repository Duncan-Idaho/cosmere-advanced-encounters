## Bancs

Kit de banc, version dans `VERSION` (à côté de ce guide). Les fichiers du kit se copient tels quels dans le module,
dans un dossier à lui (par exemple `tests/e2e/kit/`) ; on ne les modifie pas : un écart se corrige dans la source du
kit, puis le kit est rediffusé.

Les essais e2e passent par le **service de bancs** du poste : il tient la file d'attente, lance une instance Foundry
prête (système, modules du manifeste, contenu premium déjà en cache, monde ouvert), la suit et la nettoie. Le module ne
lance jamais Foundry lui-même. Sans service : « banc en jeu non disponible », et rien d'autre (pas de repli).

### Quand un essai e2e est justifié

Un essai e2e coûte une place (un Foundry et un navigateur, 0,5 à 1,5 Go) et des secondes par geste. Il est justifié
seulement pour le **geste réel** : ce que l'utilisateur fait dans l'interface (clic, glisser, menu, fiche), et ce que
seul un vrai client Foundry montre (rendu, sockets entre MJ et joueur). Le reste :

- logique pure (calculs, règles, transformation de données) : **Vitest** ;
- comportement dans Foundry sans geste (hooks, documents, API du module) : **Quench**, lancé une fois depuis le banc.

### Mise en place

Environnement de l'utilisateur (jamais dans le dépôt) : `FOUNDRY_BANCS_JETON`, seul requis ; l'adresse est
`127.0.0.1:47300` (port de départ du service), sauf `FOUNDRY_BANCS_URL` ou `FOUNDRY_BANCS_PORT`. Dépendance de développement : `@playwright/test`.

`playwright.config` :

```js
import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  globalSetup: './tests/e2e/global-setup.mjs',
  // Un monde par banc : essais en série.
  workers: 1,
  fullyParallel: false,
  timeout: 120_000,
  reporter: [['list'], ['./tests/e2e/kit/reporter.mjs']],
  // Traces gardées seulement pour un essai en échec.
  use: { trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  outputDir: 'test-results',
});
```

`tests/e2e/global-setup.mjs` : réserver, lier le module construit, activer les modules, préparer le monde ; le
teardown rendu libère le banc, même en échec.

```js
import { miseEnPlace } from './kit/mise-en-place.mjs';

export default miseEnPlace({
  module: 'mon-module',
  liens: ['dist', 'tests/e2e/module-essais'],   // module construit, module d'essai
  modules: ['mon-module-essais'],              // à activer en plus (dépendances du manifeste comprises)
  joueurs: ['Joueur'],
  preparer: async (page) => {
    // Une fois par banc, par l'API (session MJ) : personnages, scène, réglages de départ.
    await page.evaluate(async () => { /* ... */ });
  },
});
```

`tests/e2e/fixtures.mjs` :

```js
import { creerFixtures } from './kit/fixtures.mjs';

export const test = creerFixtures({ moduleEssai: 'mon-module-essais' });
export { expect } from '@playwright/test';
export { marquer } from './kit/foundry.mjs';
```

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
- après chaque essai, la fixture automatique ferme les fenêtres de chaque session, appelle
  `game.modules.get(<module d'essai>).api.remiseAZero()` si le module d'essai l'expose (état propre au module : ce
  qu'il garde hors des documents), supprime tous les documents marqués, et ferme tous les combats
  (`toutSupprimer`, par défaut `['combats']`) ;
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
