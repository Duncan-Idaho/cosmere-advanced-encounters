// Prépare le monde par l'API de Foundry, depuis une session MJ.
import type { Page } from '@playwright/test';
import { CHARACTER, MODULE_ID, PLAYER } from './constants';
import { waitForReady } from './foundry';

export async function enableModules(page: Page, ids: string[]): Promise<void> {
    await page.evaluate(async (modules) => {
        const missing = modules.filter((id) => !game.modules!.get(id));
        if (missing.length) throw new Error(`modules absents de l'instance : ${missing.join(', ')}`);
        const configuration = { ...(game.settings as any).get('core', 'moduleConfiguration') };
        for (const id of modules) configuration[id] = true;
        await (game.settings as any).set('core', 'moduleConfiguration', configuration);
    }, ids);
    await page.reload();
    await waitForReady(page);
}

/** Joueur, personnage (focus et Investiture suffisants) et scène. */
export async function seedWorld(page: Page): Promise<void> {
    await page.evaluate(
        async ({ playerName, characterName, moduleId }) => {
            const g = game as any;
            const win = globalThis as any;
            // Les notes de version recouvriraient la fiche.
            await g.settings.set(moduleId, 'latestVersion', g.modules.get(moduleId).version);
            // Quench parcourt les fichiers (instantanés) avant chaque lancement.
            const permissions = win.foundry.utils.deepClone(g.permissions);
            permissions.FILES_BROWSE = [...new Set([...permissions.FILES_BROWSE, win.CONST.USER_ROLES.PLAYER])];
            await g.settings.set('core', 'permissions', permissions);

            const player = await win.User.create({ name: playerName, role: win.CONST.USER_ROLES.PLAYER });
            const character = await win.Actor.create({
                name: characterName,
                type: 'character',
                ownership: { default: 0, [player.id]: win.CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER },
                system: {
                    attributes: { str: { value: 2 }, spd: { value: 2 }, wil: { value: 3 } },
                    resources: {
                        foc: { max: { override: 12, useOverride: true } },
                        inv: { max: { override: 12, useOverride: true } },
                    },
                },
            });
            await player.update({ character: character.id });

            const scene = await win.Scene.create({
                name: 'Scène démo',
                width: 2000,
                height: 2000,
                padding: 0,
                grid: { size: 100, distance: 5, units: 'ft' },
                tokenVision: false,
            });
            await scene.activate();
        },
        { playerName: PLAYER, characterName: CHARACTER, moduleId: MODULE_ID },
    );
}
