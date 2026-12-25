// Installe le module publié comme le ferait un utilisateur : l'URL du manifeste, dans l'écran de configuration.
//   MANIFEST_URL=https://github.com/<dépôt>/releases/latest/download/module.json npm run test:release
// Modèle : Duncan-Idaho/cosmere-encounter-hud, tests/e2e/release/install.spec.ts (9b90d1a).
import { expect, test } from '@playwright/test';
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { SYSTEM_FULL_SPEED, systemAction, walkSpeed } from '../actions';
import { CHARACTER, ENHANCED_SYSTEM, GM, MODULE_ID, WORLD } from '../constants';
import { join, leave, moduleErrors, VIEWPORT } from '../foundry';
import { instanceFolder, startInstance } from '../instance';
import { newFight, state, useAction } from '../play';
import { activerModules } from '../kit/foundry.mjs';
import { seedWorld } from '../seed';

const manifestUrl = process.env.MANIFEST_URL;

test('le module s’installe par l’URL de son manifeste, sans avertissement, et ajoute le déplacement', async ({ browser }) => {
    expect(manifestUrl, 'MANIFEST_URL : l’adresse du module.json à installer').toBeTruthy();
    const published = (await (await fetch(manifestUrl!)).json()) as {
        version: string;
        relationships: { requires: { id: string; manifest: string }[] };
    };

    const instance = startInstance([]);
    try {
        const folder = path.join(instanceFolder(), 'donnees', 'Data', 'modules', MODULE_ID);
        expect(existsSync(folder), 'instance neuve, sans le module').toBe(false);

        // instance.ps1 ouvre un monde ; l'installation se fait dans l'écran de configuration.
        const first = await join(browser, instance.url, GM);
        await first.page.waitForFunction(
            () => (game.settings as any).get('cosmere-rpg', 'latestVersion') === (game.system as any).version,
            null,
            { timeout: 90_000 },
        );
        await first.page.evaluate(() => void game.shutDown());
        await first.page.waitForURL('**/setup');
        await leave(first);

        const context = await browser.newContext({ baseURL: instance.url, viewport: VIEWPORT });
        const setup = await context.newPage();
        await setup.goto('/setup');
        // Visites guidées et demande de télémétrie recouvrent l'écran d'une instance neuve.
        await setup.getByRole('heading', { name: 'Add-on Modules' }).click();
        await setup.getByRole('button', { name: 'Install Module' }).click();
        const installer = setup.locator('#install-package');
        const install = async (id: string, url: string) => {
            await installer.locator('input[name="manifestURL"]').fill(url);
            await installer.locator('button[data-action="installUrl"]').click();
            await expect.poll(() => existsSync(path.join(folder, '..', id, 'module.json')), { timeout: 120_000 }).toBe(true);
        };
        // Ce que le module exige d'abord, à l'adresse que donne son manifeste.
        const required = published.relationships.requires;
        expect(required.map(({ id }) => id)).toContain(ENHANCED_SYSTEM);
        for (const { id, manifest } of required) await install(id, manifest);
        await install(MODULE_ID, manifestUrl!);

        const installed = path.join(folder, 'module.json');
        expect(lstatSync(folder).isSymbolicLink()).toBe(false);
        expect(JSON.parse(readFileSync(installed, 'utf8'))).toMatchObject({ id: MODULE_ID, version: published.version });

        await setup.evaluate((world) => game.post({ action: 'launchWorld', world }), WORLD);
        await expect.poll(async () => (await (await fetch(`${instance.url}/api/status`)).json()).active).toBe(true);
        await context.close();

        const gm = await join(browser, instance.url, GM);
        // La fenêtre « Gérer les modules » est celle qui dit si le système convient.
        const row = await gm.page.evaluate(async (id) => {
            const g = globalThis as any;
            const app = new g.foundry.applications.sidebar.apps.ModuleManagement();
            await app.render({ force: true });
            const entry = app.element.querySelector(`[data-module-id="${id}"]`) as HTMLElement | null;
            const result = {
                found: !!entry,
                disabled: !!entry?.querySelector<HTMLInputElement>('input[type="checkbox"]')?.disabled,
                warnings: entry?.querySelectorAll('.warning, .unavailable, .error, .tag.incompatible').length ?? -1,
                html: entry?.outerHTML ?? '',
            };
            await app.close();
            return result;
        }, MODULE_ID);
        console.log(row.html.replace(/\s+/g, ' '));
        expect(row).toMatchObject({ found: true, disabled: false, warnings: 0 });

        await activerModules(gm.page, [ENHANCED_SYSTEM, MODULE_ID]);
        await seedWorld(gm.page);
        const warnings = await gm.page.evaluate(() => (ui as any).notifications.queue?.map((n: any) => n.message) ?? []);
        expect(warnings.filter((w: string) => w.includes(MODULE_ID))).toEqual([]);

        const fight = await newFight(gm.page, CHARACTER);
        const speed = await walkSpeed(gm.page);
        await useAction(gm.page, fight, await systemAction(gm.page, SYSTEM_FULL_SPEED));
        await expect.poll(() => state(gm.page, fight)).toMatchObject({ walk: speed, actions: 2 });
        expect(moduleErrors(gm)).toEqual([]);
        await leave(gm);
    } finally {
        instance.stop();
    }
});
