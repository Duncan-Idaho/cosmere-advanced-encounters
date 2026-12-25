// Le module sans le module d'essai du banc, comme chez l'utilisateur : ce dernier enveloppe `Hooks.on` et peut masquer une
// panne au démarrage.
import type { Page } from '@playwright/test';
import { CHARACTER, ENHANCED_SYSTEM, FIXTURES_ID, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { waitForReady } from './foundry';
import { newFight, state } from './play';

const setModule = async (page: Page, id: string, active: boolean) => {
    await page.evaluate(
        async ({ id, active }) => {
            const settings = (game as any).settings;
            await settings.set('core', 'moduleConfiguration', { ...settings.get('core', 'moduleConfiguration'), [id]: active });
        },
        { id, active },
    );
    await page.reload();
    await waitForReady(page);
    await page.waitForFunction(() => (globalThis as any).canvas.ready === true);
};

test('sans le module d’essai, le module démarre en entier et règle les tours', async ({ gmSession }) => {
    const { page, errors } = gmSession;
    const before = errors.length;
    try {
        await setModule(page, FIXTURES_ID, false);
        const started = await page.evaluate(
            ({ id, fixtures }) => {
                const g = globalThis as any;
                return {
                    fixtures: g.game.modules.get(fixtures).active as boolean,
                    api: Object.keys(g.game.modules.get(id).api).sort(),
                    combat: g.CONFIG.Combat.documentClass.name as string,
                    combatant: g.CONFIG.Combatant.documentClass.name as string,
                    settings: [...g.game.settings.settings.keys()].filter((key: string) => key.startsWith(`${id}.`)).length as number,
                };
            },
            { id: MODULE_ID, fixtures: FIXTURES_ID },
        );
        expect(started).toMatchObject({
            fixtures: false,
            api: ['addActionGroup', 'getRemainingReactions', 'registerActionCost', 'registerActionFilter', 'useReaction'],
            combat: 'AdvancedCosmereCombat',
            combatant: 'AdvancedCosmereCombatant',
        });
        expect(started.settings).toBeGreaterThan(7);

        // La file du socle remet les actions à zéro au tour, avec ce que l'état prend
        const fight = await newFight(page, CHARACTER);
        await page.evaluate(async (id) => {
            const { combat } = game as any;
            const { actor } = combat.combatants.get(id);
            await combat.nextTurn();
            await actor.toggleStatusEffect('stunned', { active: true });
            await combat.setCurrentTurnFromCombatant(combat.combatants.get(id));
        }, fight.combatantId);
        await expect.poll(() => state(page, fight)).toMatchObject({ actions: 1, reactions: 0 });
        await page.evaluate(async (name) => {
            await (game as any).actors.getName(name).toggleStatusEffect('stunned', { active: false });
        }, CHARACTER);
        // Rendue avant de supprimer la rencontre : sinon le module écrirait sur un combattant disparu
        await expect.poll(() => state(page, fight)).toMatchObject({ reactions: 1 });
        await page.evaluate(() => (game as any).combat.delete());
        expect(errors.slice(before).filter((e) => e.includes(MODULE_ID) || e.includes(ENHANCED_SYSTEM))).toEqual([]);
    } finally {
        await setModule(page, FIXTURES_ID, true);
    }
});

test('le socle coupé : le MJ en est averti, en clair', async ({ gmSession }) => {
    const { page } = gmSession;
    try {
        await setModule(page, ENHANCED_SYSTEM, false);
        await expect(page.locator('.notification.error', { hasText: 'needs the module Cosmere Enhanced System' })).toHaveCount(1);
    } finally {
        await setModule(page, ENHANCED_SYSTEM, true);
    }
});
