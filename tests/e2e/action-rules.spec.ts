// Actions réservées et coût modifié par un autre module (tests/e2e/test-module), joués depuis la fiche, à la souris,
// en MJ puis en joueur.
import type { Page } from '@playwright/test';
import { refill, testAction } from './actions';
import { CHARACTER, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, waitForReady, type Session } from './foundry';
import { answerDialogs, closeWindows, newFight, useFromSheet, type Fight } from './play';

const NAME = 'Banc réserve';

/** Groupes enregistrés, sous la forme « nom restant », et coûts des actions décomptées. */
const groups = (page: Page, fight: Fight) =>
    page.evaluate(
        ({ id, moduleId }) => {
            const flags = (game as any).combat.combatants.get(id).flags[moduleId];
            return {
                groups: flags.actionsAvailableGroups.map((g: any) => `${g.name} ${g.remaining}`) as string[],
                used: flags.actionsUsed.map((a: any) => a.cost) as number[],
            };
        },
        { id: fight.combatantId, moduleId: MODULE_ID },
    );

const addGroup = (page: Page, fight: Fight) =>
    page.evaluate(
        async ({ id, moduleId, name }) => {
            const g = game as any;
            await g.modules.get(moduleId).api.addActionGroup(g.combat.combatants.get(id), { name, count: 1, filter: 'cae-e2e.reserved' });
        },
        { id: fight.combatantId, moduleId: MODULE_ID, name: NAME },
    );

/** Fin du tour, puis tour suivant du même combattant. */
const nextTurn = (gm: Page, fight: Fight) =>
    gm.evaluate(async (id) => {
        const combat = (game as any).combat;
        await combat.nextTurn();
        await combat.setCurrentTurnFromCombatant(combat.combatants.get(id));
    }, fight.combatantId);

const setting = (gm: Page, key: string, value: unknown) =>
    gm.evaluate(({ moduleId, k, v }) => (game.settings as any).set(moduleId, k, v), { moduleId: MODULE_ID, k: key, v: value });

for (const role of ['MJ', 'joueur'] as const) {
    test.describe(`actions réservées, en ${role}`, () => {
        let gm: Page;
        let page: Page;
        let session: Session;
        let fight: Fight;
        let errorsBefore: number;

        test.beforeEach(async ({ gmSession, playerSession }) => {
            gm = gmSession.page;
            session = role === 'MJ' ? gmSession : playerSession;
            page = session.page;
            errorsBefore = moduleErrors(session).length + moduleErrors(gmSession).length;
            await refill(gm);
            fight = await newFight(gm, CHARACTER);
            await expect.poll(() => page.evaluate((id) => !!(game as any).combat?.combatants.get(id), fight.combatantId)).toBe(true);
            await expect.poll(() => groups(page, fight)).toEqual({ groups: ['base 3'], used: [] });
        });

        test.afterEach(async ({ gmSession }) => {
            await closeWindows(page);
            expect(moduleErrors(session).length + moduleErrors(gmSession).length).toBe(errorsBefore);
        });

        /** Joue l'action depuis la fiche et attend son décompte. */
        const play = async (systemId: string) => {
            const item = await testAction(gm, systemId);
            const before = (await groups(page, fight)).used.length;
            await useFromSheet(page, fight, item);
            await answerDialogs(page, async () => (await groups(page, fight)).used.length > before);
        };

        test("réservée d'abord si elle convient, après un rechargement aussi ; finie au tour suivant", async () => {
            await addGroup(page, fight);
            await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 3', `${NAME} 1`], used: [] });
            await page.reload();
            await waitForReady(page);

            await play('cae-e2e-other');
            await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 2', `${NAME} 1`], used: [1] });
            await play('cae-e2e-reserved');
            await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 2', `${NAME} 0`], used: [1, 1] });
            // La réserve vide, la même action prend dans les actions ordinaires.
            await play('cae-e2e-reserved');
            await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 1', `${NAME} 0`], used: [1, 1, 1] });

            await nextTurn(gm, fight);
            await expect.poll(() => groups(page, fight)).toEqual({ groups: ['base 3'], used: [] });
        });

        test('coût mis à 0 : rien de consommé, pas d’avertissement, même sans action restante', async () => {
            for (let i = 0; i < 3; i++) await play('cae-e2e-other');
            await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 0'], used: [1, 1, 1] });
            const warned = () =>
                page.evaluate(() => {
                    const win = globalThis as any;
                    win.caeWarnings = [];
                    win.caeWarn ??= win.ui.notifications.warn;
                    win.ui.notifications.warn = function (message: string, ...rest: unknown[]) {
                        win.caeWarnings.push(message);
                        return win.caeWarn.call(this, message, ...rest);
                    };
                });
            await warned();
            await play('cae-e2e-free');
            await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 0'], used: [1, 1, 1, 0] });
            expect(await page.evaluate(() => (globalThis as any).caeWarnings)).toEqual([]);
            // Le même compteur voit bien l'avertissement d'une action ordinaire.
            await useFromSheet(page, fight, await testAction(gm, 'cae-e2e-other'));
            await expect.poll(() => page.evaluate(() => (globalThis as any).caeWarnings.length)).toBeGreaterThan(0);
            await page.evaluate(() => {
                const win = globalThis as any;
                win.ui.notifications.warn = win.caeWarn;
            });
        });
    });
}

test.describe('actions réservées : tracker et tours', () => {
    let gm: Page;
    let fight: Fight;

    test.beforeEach(async ({ gmSession }) => {
        gm = gmSession.page;
        await closeWindows(gm);
        fight = await newFight(gm, CHARACTER);
    });

    test('boutons du tracker : prendre puis rendre, dans le bon groupe', async () => {
        await addGroup(gm, fight);
        const row = gm.locator(`#combat li.combatant[data-combatant-id="${fight.combatantId}"]`);
        if (!(await row.isVisible())) await gm.locator('#sidebar [data-tab="combat"]').first().click();
        const reserved = row.locator('button.actions-reserved');
        await expect(reserved).toHaveAttribute('data-tooltip-text', `Use reserved action: ${NAME}`);
        await reserved.click();
        await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 3', `${NAME} 0`], used: [1] });
        await row.locator('button.actions-available').click();
        await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 2', `${NAME} 0`], used: [1, 1] });
        await row.locator(`button[data-action="restoreAction"][action-group-name="base"]`).click();
        await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 3', `${NAME} 0`], used: [1] });
        await row.locator(`button[data-action="restoreAction"][action-group-name="${NAME}"]`).click();
        await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 3', `${NAME} 1`], used: [] });
    });

    test('un module qui réserve à chaque tour : le groupe est là à chaque tour, même resté intact', async () => {
        await gm.evaluate(() => void ((globalThis as any).caeE2eEachTurn = true));
        try {
            for (let i = 0; i < 3; i++) {
                await nextTurn(gm, fight);
                await gm.waitForTimeout(500);
                await expect.poll(() => groups(gm, fight)).toEqual({ groups: ['base 3', `${NAME} 1`], used: [] });
            }
        } finally {
            await gm.evaluate(() => void ((globalThis as any).caeE2eEachTurn = false));
        }
    });

    test('remise à zéro manuelle : seules les actions réservées finissent au tour suivant', async () => {
        await setting(gm, 'refreshCombatantActionsWhen', 'onlyManual');
        try {
            await addGroup(gm, fight);
            await gm.evaluate(async (id) => {
                const combatant = (game as any).combat.combatants.get(id);
                const base = combatant.flags['cosmere-advanced-encounters'].actionsAvailableGroups;
                base[0] = { ...base[0], remaining: 2, used: 1 };
                await combatant.setFlag('cosmere-advanced-encounters', 'actionsAvailableGroups', [...base]);
            }, fight.combatantId);
            await nextTurn(gm, fight);
            await expect.poll(() => groups(gm, fight)).toMatchObject({ groups: ['base 2'] });
        } finally {
            await setting(gm, 'refreshCombatantActionsWhen', 'turnStart');
        }
    });
});
