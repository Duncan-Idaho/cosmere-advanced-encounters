// Installe les modules de règles depuis la source en ligne de Foundry, comme le fait l'humain : écran de
// configuration, liste des paquets, installation. La licence de l'instance (celle de l'atelier, au compte
// de l'humain) donne droit au contenu premium ; elle n'est jamais lue ici.
// Modèle : Duncan-Idaho/cosmere-encounter-hud, tests/e2e/premium.ts (9b90d1a).
import type { Browser, Page } from '@playwright/test';
import { GM, WORLD } from './constants';
import { join } from './foundry';

const TIMEOUT = 600_000;

/** L'adresse d'un contenu protégé donne accès à son téléchargement : jamais dans un journal. */
const withoutUrls = (message: string) => message.replace(/https?:\/\/[^\s"')\]]+/g, '<adresse>');

async function launchWorld(page: Page): Promise<void> {
    await page.evaluate(async (world) => {
        await (game as any).post({ action: 'launchWorld', world });
    }, WORLD);
}

/** Ferme le monde, installe les modules dans leur dernière version, puis le rouvre. */
export async function installModules(browser: Browser, baseURL: string, ids: string[]): Promise<void> {
    const { context, page } = await join(browser, baseURL, GM);
    try {
        // Fermer pendant la migration d'un monde neuf la casserait.
        await page.waitForFunction(
            () => (game.settings as any).get('cosmere-rpg', 'latestVersion') === (game.system as any).version,
            null,
            { timeout: 90_000 },
        );
        await page.evaluate(() => void (game as any).shutDown());
        await page.waitForURL(/\/setup/, { timeout: 90_000 });
        await page.waitForFunction(
            () => typeof (globalThis as any).game?.getPackages === 'function' && !!game.i18n,
            null,
            { timeout: 90_000 },
        );

        page.setDefaultTimeout(TIMEOUT);
        // La première demande de la liste peut expirer côté Foundry (30 s) et rendre une liste vide : on redemande.
        await page.evaluate(async () => {
            for (let essai = 0; essai < 6; essai++) {
                if ((await (game as any).getPackages({ type: 'module' })).size) return;
                await new Promise((resolve) => setTimeout(resolve, 15_000));
            }
        });
        for (const id of ids) {
            const version = await page.evaluate(async (id) => {
                const setup = game as any;
                const listed = (await setup.getPackages({ type: 'module' })).get(id);
                if (!listed) throw new Error(`${id} : absent de la liste des paquets de Foundry (réseau ?)`);
                if (listed.protected && !listed.owned) throw new Error(`${id} : la licence de l'instance ne donne pas ce contenu`);
                const installed = await setup.installPackage({ type: 'module', id, manifest: listed.manifest, notify: false });
                return installed.version as string;
            }, id);
            console.log(`Installé depuis la source : ${id} ${version}`);
        }

        await launchWorld(page);
        await page.waitForFunction(async () => (await (await fetch('/api/status')).json()).active, null, {
            timeout: 90_000,
            polling: 500,
        });
    } catch (error) {
        // Sans `cause` : l'erreur d'origine garderait les adresses.
        throw new Error(withoutUrls(error instanceof Error ? error.message : String(error)));
    } finally {
        await context.close();
    }
}
