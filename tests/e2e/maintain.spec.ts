// Action maintenue : réutilisée tant que dure son effet, elle se compte comme une action gratuite (coût du catalogue du
// socle au moment de l'usage). Action d'essai inventée, inscrite au catalogue par le module d'essai.
import type { Page } from '@playwright/test';
import { CHARACTER, MARK, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { settled } from './foundry';
import { answerDialogs, newFight, state, useFromSheet, type Fight } from './play';

const SYSTEM_ID = 'cae-e2e-maintain';

test.describe('action maintenue', () => {
    let gm: Page;
    let player: Page;
    let fight: Fight;
    let actionId: string;

    const freeActions = (page: Page) =>
        page.evaluate(
            ({ id, moduleId }) => ((game as any).combat.combatants.get(id).getFlag(moduleId, 'freeActionsUsed') ?? []).length as number,
            { id: fight.combatantId, moduleId: MODULE_ID },
        );
    const actions = async () => (await state(player, fight))!.actions;
    const effects = () =>
        gm.evaluate(
            ({ name, id }) => {
                const actor = game.actors.getName(name) as any;
                const origin = actor.items.get(id).uuid;
                return actor.effects.filter((e: any) => e.origin === origin).length as number;
            },
            { name: CHARACTER, id: actionId },
        );

    /** Depuis la fiche du joueur, et le décompte fini chez les deux. */
    const use = async (done: () => Promise<boolean>, item = actionId) => {
        await useFromSheet(player, fight, item);
        await answerDialogs(player, done);
        await expect.poll(done).toBe(true);
        await settled(gm, player);
    };

    test.beforeEach(async ({ gmSession, playerSession, reglages }) => {
        gm = gmSession.page;
        player = playerSession.page;
        await reglages.poser('cosmere-enhanced-system.automation', { default: 'auto', rules: {} });
        await reglages.poser(`${MODULE_ID}.checkActionUsability`, 'block');
        actionId = await gm.evaluate(
            async ({ name, id, mark }) => {
                const actor = game.actors.getName(name) as any;
                for (const effect of [...actor.effects]) await effect.delete();
                const [item] = await actor.createEmbeddedDocuments('Item', [
                    {
                        name: 'Banc maintien',
                        type: 'action',
                        flags: mark,
                        system: { id, type: 'basic', activation: { type: 'utility', cost: { type: 'act', value: 1 } } },
                    },
                ]);
                return item.id as string;
            },
            { name: CHARACTER, id: SYSTEM_ID, mark: MARK },
        );
        fight = await newFight(gm);
        await expect.poll(() => state(player, fight)).not.toBeNull();
    });

    test('1 action, puis gratuite tant que dure l’effet, puis de nouveau 1 action', async () => {
        await use(async () => (await actions()) === 2);
        await expect.poll(effects).toBe(1);
        expect(await freeActions(gm)).toBe(0);

        await use(async () => (await freeActions(player)) === 1);
        expect(await actions()).toBe(2);

        await gm.evaluate(async (name) => {
            const actor = game.actors.getName(name) as any;
            for (const effect of [...actor.effects]) await effect.delete();
        }, CHARACTER);
        await expect.poll(effects).toBe(0);
        await settled(gm, player);
        await use(async () => (await actions()) === 1);
        expect(await freeActions(gm)).toBe(1);
    });

    test('sans action restante, le maintien reste permis avec « block »', async () => {
        await use(async () => (await actions()) === 2);
        const spender = await gm.evaluate(
            async ({ name, mark }) => {
                const actor = game.actors.getName(name) as any;
                const [item] = await actor.createEmbeddedDocuments('Item', [
                    {
                        name: 'Banc dépense',
                        type: 'action',
                        flags: mark,
                        system: { id: 'cae-e2e-spender', type: 'basic', activation: { type: 'utility', cost: { type: 'act', value: 2 } } },
                    },
                ]);
                return item.id as string;
            },
            { name: CHARACTER, mark: MARK },
        );
        await use(async () => (await actions()) === 0, spender);
        await use(async () => (await freeActions(player)) === 1);
        expect(await actions()).toBe(0);
    });

    test('maintenue par la fenêtre du début du tour : action gratuite', async () => {
        await use(async () => (await actions()) === 2);
        await expect.poll(effects).toBe(1);

        await gm.evaluate(async (id) => {
            const combat = (game as any).combat;
            await combat.nextRound();
            await combat.setCurrentTurnFromCombatant(combat.combatants.get(id));
        }, fight.combatantId);

        const dialog = player.locator('.application.ces-reinfuse');
        await expect(dialog).toBeVisible();
        await expect.poll(actions).toBe(3);
        await dialog.locator('input[name^="maintain."]').check();
        await dialog.locator('button[data-action="ok"]').click();
        await answerDialogs(player, async () => (await freeActions(player)) === 1);
        await settled(gm, player);
        expect(await actions()).toBe(3);
        expect(await freeActions(gm)).toBe(1);
        expect(await effects()).toBe(1);
    });
});
