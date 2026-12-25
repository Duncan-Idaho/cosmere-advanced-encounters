// Prépare le monde par l'API de Foundry, depuis une session MJ.
import type { Page } from '@playwright/test';
import { CHARACTER, MODULE_ID, PLAYER } from './constants';

/** Joueur, personnage (focus et Investiture suffisants) et scène : l'état de départ de chaque essai. */
export async function seedWorld(page: Page): Promise<void> {
    await page.evaluate(
        async ({ playerName, characterName, moduleId }) => {
            const g = game as any;
            const win = globalThis as any;
            // Les notes de version recouvriraient la fiche.
            await g.settings.set(moduleId, 'latestVersion', g.modules.get(moduleId).version);
            // La proposition du socle d'ajouter ses actions aussi, à un rechargement.
            if (g.modules.get('cosmere-enhanced-system')?.active) await g.settings.set('cosmere-enhanced-system', 'actionsOffered', 'yes');
            // Quench parcourt les fichiers (instantanés) avant chaque lancement.
            const permissions = win.foundry.utils.deepClone(g.permissions);
            permissions.FILES_BROWSE = [...new Set([...permissions.FILES_BROWSE, win.CONST.USER_ROLES.PLAYER])];
            await g.settings.set('core', 'permissions', permissions);

            // Créé par la mise en place du kit ; l'essai de release, lui, part d'un monde sans joueur.
            const player = g.users.getName(playerName) ?? (await win.User.create({ name: playerName, role: win.CONST.USER_ROLES.PLAYER }));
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
