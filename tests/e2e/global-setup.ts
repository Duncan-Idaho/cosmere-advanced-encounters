// Banc par le service de bancs du poste (kit de banc, tests/e2e/kit/) : réserve une place, lie le module construit,
// le module d'essai et les modules du banc, active les modules, prépare le monde ; la fonction rendue libère la place,
// même en échec. Le contenu premium (modules de règles) vient du cache du service. Sans service : « banc en jeu non
// disponible », sans repli.
import { miseEnPlace } from './kit/mise-en-place.mjs';
import { CONTENT_MODULES, FIXTURES_ID, GM, MODULE_ID, PLAYER } from './constants';
import { fetchCards, fetchQuench } from './dependances';
import { seedWorld } from './seed';

export default async function globalSetup(): Promise<() => Promise<void>> {
    // build/ : le module construit (`npm run build`, fait par `npm run test:e2e`).
    // Avec les deux modules (`playwright.cards.config.ts`) : Cosmere Advanced Cards en plus.
    const withCards = !!process.env.E2E_CARDS;
    // Téléchargés avant la réservation : la place n'attend pas le réseau.
    const liens = ['build', await fetchQuench(), 'tests/e2e/test-module', ...(withCards ? [await fetchCards()] : [])];
    const setup = miseEnPlace({
        module: MODULE_ID,
        liens,
        modules: ['quench', FIXTURES_ID, ...CONTENT_MODULES, ...(withCards ? ['cosmere-advanced-cards'] : [])],
        generation: '13',
        mj: GM,
        joueurs: [PLAYER],
        preparer: seedWorld,
    });
    return setup();
}
