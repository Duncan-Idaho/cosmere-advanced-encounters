// Banc par le service de bancs du poste (kit de banc, tests/e2e/kit/) : réserve une place, lie le module construit,
// le module d'essai et les modules du banc, active les modules, prépare le monde ; la fonction rendue libère la place,
// même en échec. Le socle et le contenu premium (modules de règles) sont servis par l'instance. Sans service : « banc en
// jeu non disponible », sans repli.
import { miseEnPlace } from './kit/mise-en-place.mjs';
import { BASELINE, CONTENT_MODULES, ENHANCED_SYSTEM, FIXTURES_ID, GENERATION, GM, MODULE_ID, PLAYER, SECOND_PLAYER } from './constants';
import { fetchBaseline, fetchCards, fetchQuench } from './dependances';
import { seedWorld } from './seed';

export default async function globalSetup(): Promise<() => Promise<void>> {
    // build/ : le module construit (`npm run build`, fait par `npm run test:e2e`).
    // Téléchargés avant la réservation : la place n'attend pas le réseau.
    // Avec les deux modules (`playwright.cards.config.ts`) : Cosmere Advanced Cards en plus.
    const withCards = !!process.env.E2E_CARDS;
    const liens = [
        // Côte à côte : la 1.3.1.20 publiée, sans le socle. Sinon le module construit remplace la release servie.
        BASELINE ? await fetchBaseline() : 'build',
        await fetchQuench(),
        'tests/e2e/test-module',
        ...(withCards ? [await fetchCards()] : []),
    ];
    return miseEnPlace({
        module: MODULE_ID,
        liens,
        modules: [...(BASELINE ? [] : [ENHANCED_SYSTEM]), 'quench', FIXTURES_ID, ...CONTENT_MODULES, ...(withCards ? ['cosmere-advanced-cards'] : [])],
        generation: String(GENERATION),
        mj: GM,
        joueurs: [PLAYER, SECOND_PLAYER],
        preparer: seedWorld,
    })();
}
