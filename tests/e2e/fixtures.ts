// Fixtures du kit de banc (tests/e2e/kit/fixtures.mjs) : une session MJ et une session joueur par worker (le MJ
// d'abord), avec le canevas ; après chaque essai, remise à zéro par l'API (fenêtres fermées, `api.remiseAZero()` du
// module d'essai, documents marqués supprimés, combats fermés). Les essais du module les lisent sous les noms
// `gmSession` et `playerSession`.
import { creerFixtures } from './kit/fixtures.mjs';
import { FIXTURES_ID, GM, PLAYER } from './constants';
import { stillControls, type Session } from './foundry';

interface WorkerFixtures {
    gmSession: Session;
    playerSession: Session;
}

const kit = creerFixtures({ mj: GM, joueur: PLAYER, canvas: true, moduleEssai: FIXTURES_ID });

export const test = kit.extend<object, WorkerFixtures>({
    gmSession: [async ({ mj }, use) => use(await stillControls(mj)), { scope: 'worker' }],
    playerSession: [async ({ joueur }, use) => use(await stillControls(joueur)), { scope: 'worker' }],
});

export { expect } from '@playwright/test';
export { marquer } from './kit/foundry.mjs';
