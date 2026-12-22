// Foundry 14, hors service : le service de bancs n'a pas de système Cosmere pour Foundry 14 ; ce banc garde son
// instance (tests/e2e/instance.ts), avec le système 3.1.2 au manifeste ouvert et sans les modules de règles.
// Mêmes gestes que le kit ensuite : activation, joueur, monde ; les essais lisent l'adresse dans
// FOUNDRY_BANCS_INSTANCE, comme avec le service.
import { chromium } from '@playwright/test';
import { activerModules, assurerUtilisateur, connecter, quitter } from './kit/foundry.mjs';
import { FIXTURES_ID, GM, MODULE_ID, PLAYER } from './constants';
import { fetchQuench, fetchSystem } from './dependances';
import { startInstance } from './instance';
import { seedWorld } from './seed';

export default async function globalSetup(): Promise<() => void> {
    const instance = startInstance(['build', await fetchQuench(), 'tests/e2e/test-module'], { system: await fetchSystem() });
    const stop = () => {
        if (process.env.E2E_KEEP) console.log(`Instance laissée en marche (E2E_KEEP) : ${instance.url}`);
        else instance.stop();
    };
    try {
        process.env.FOUNDRY_BANCS_INSTANCE = instance.url;
        const browser = await chromium.launch();
        try {
            const gm = await connecter(browser, instance.url, GM);
            await activerModules(gm.page, [MODULE_ID, 'quench', FIXTURES_ID]);
            await assurerUtilisateur(gm.page, PLAYER);
            await seedWorld(gm.page);
            await quitter(gm);
        } finally {
            await browser.close();
        }
    } catch (error) {
        instance.stop();
        throw error;
    }
    return stop;
}
