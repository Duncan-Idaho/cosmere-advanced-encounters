// Lance l'instance, installe les modules de règles depuis la source, prépare le monde ; la fonction rendue
// arrête l'instance (par son pid).
import { chromium } from '@playwright/test';
import { CONTENT_MODULES, FIXTURES_ID, GENERATION, GM, MODULE_ID } from './constants';
import { join, leave } from './foundry';
import { fetchCards, fetchQuench, fetchSystem, startInstance } from './instance';
import { installModules } from './premium';
import { enableModules, seedWorld } from './seed';

export default async function globalSetup(): Promise<() => void> {
    // build/ : le module construit (`npm run build`, fait par `npm run test:e2e`).
    // Avec les deux modules (`playwright.cards.config.ts`) : Cosmere Advanced Cards en plus.
    const withCards = !!process.env.E2E_CARDS;
    const modules = ['build', await fetchQuench(), 'tests/e2e/test-module', ...(withCards ? [await fetchCards()] : [])];
    // En V14, les modules de règles déclarent `maximum: "13"` : le banc s'en passe.
    const content = GENERATION === 13 ? CONTENT_MODULES : [];
    const instance = startInstance(modules, GENERATION === 13 ? {} : { system: await fetchSystem() });
    const stop = () => {
        if (process.env.E2E_KEEP) console.log(`Instance laissée en marche (E2E_KEEP) : ${instance.url}`);
        else instance.stop();
    };

    try {
        // Lu par les processus des essais.
        process.env.E2E_BASE_URL = instance.url;
        const browser = await chromium.launch();
        try {
            if (content.length) await installModules(browser, instance.url, content);
            const gm = await join(browser, instance.url, GM);
            await enableModules(gm.page, [MODULE_ID, 'quench', FIXTURES_ID, ...content, ...(withCards ? ['cosmere-advanced-cards'] : [])]);
            await seedWorld(gm.page);
            await leave(gm);
        } finally {
            await browser.close();
        }
    } catch (error) {
        instance.stop();
        throw error;
    }
    return stop;
}
