// Surprised : retiré à la fin du tour, avertissement au choix d'un tour rapide. Vraie souris, en MJ et en joueur.
import type { Page } from '@playwright/test';
import { MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors } from './foundry';
import { seatCombat, type Seat, type Table } from './tracker';

test.describe('Surprised', () => {
    let gm: Page;
    let player: Page;
    let table: Table;
    let errorsBefore: number;

    const row = (page: Page, seat: Seat, index = 0) =>
        page.locator(`#combat li.combatant[data-combatant-id="${seat.combatantIds[index]}"]`);

    const surprise = (seat: Seat, active = true) =>
        gm.evaluate(
            async ({ id, on }) => {
                const actor = (game as any).combat.combatants.get(id).actor;
                await actor.toggleStatusEffect('surprised', { active: on });
            },
            { id: seat.combatantIds[0], on: active },
        );

    const look = (seat: Seat, index = 0) =>
        gm.evaluate(
            ({ id, moduleId }) => {
                const c = (game as any).combat.combatants.get(id);
                const flags = c.flags[moduleId];
                return {
                    surprised: c.actor.statuses.has('surprised') as boolean,
                    actions: flags.actionsAvailableGroups?.[0]?.remaining as number,
                    reactions: flags.reactionsAvailable?.[0]?.remaining as number,
                };
            },
            { id: seat.combatantIds[index], moduleId: MODULE_ID },
        );

    const messages = () =>
        gm.evaluate(
            () => (game as any).messages.filter((m: any) => m.content.includes('no longer Surprised')).length as number,
        );

    const current = () => gm.evaluate(() => ((game as any).combat.combatant?.id ?? null) as string | null);

    /** Donne le tour par le bouton de la ligne. */
    const activate = async (page: Page, seat: Seat, index = 0) => {
        await row(page, seat, index).locator('[data-action="activateCombatant"]').click();
        await expect.poll(current).toBe(seat.combatantIds[index]);
        // Le temps du début de tour, chez le MJ.
        await gm.waitForTimeout(800);
    };

    const endTurnButton = (page: Page) => page.locator('#combat button[data-action="nextTurn"]');
    const nextRound = async () => {
        await gm.locator('#combat button[data-action="nextRound"]').click();
        await expect.poll(current).toBeNull();
    };

    const setting = (key: string, value: unknown) =>
        gm.evaluate(({ moduleId, k, v }) => (game.settings as any).set(moduleId, k, v), {
            moduleId: MODULE_ID,
            k: key,
            v: value,
        });

    const speedWarnings = (page: Page) =>
        page.locator('.notification', { hasText: 'cannot take a fast turn' });

    test.beforeEach(async ({ gmSession, playerSession }) => {
        gm = gmSession.page;
        player = playerSession.page;
        await gm.evaluate(async () => {
            const g = game as any;
            for (const name of ['Banc boss', 'Banc PNJ du MJ', 'Banc PNJ confié', 'Personnage démo']) {
                await g.actors.getName(name)?.toggleStatusEffect('surprised', { active: false });
            }
            await g.messages.documentClass.deleteDocuments([], { deleteAll: true });
        });
        for (const page of [gm, player]) await page.evaluate(() => (globalThis as any).ui.notifications.clear());
        errorsBefore = moduleErrors(gmSession).length + moduleErrors(playerSession).length;
        table = await seatCombat(gm, [player]);
    });

    test.afterEach(async ({ gmSession, playerSession }) => {
        await setting('conditionsApplyToActions', true);
        await setting('refreshCombatantActionsWhen', 'turnStart');
        expect(moduleErrors(gmSession).length + moduleErrors(playerSession).length).toBe(errorsBefore);
    });

    test('joueur : « End Turn » retire l’état, sans rendre la réaction avant le tour suivant', async () => {
        await surprise(table.hero);
        await activate(player, table.hero);
        await expect.poll(() => look(table.hero)).toEqual({ surprised: true, actions: 2, reactions: 0 });
        await endTurnButton(player).click();
        await expect.poll(() => look(table.hero)).toEqual({ surprised: false, actions: 2, reactions: 0 });
        await expect.poll(messages).toBe(1);
        await nextRound();
        await activate(player, table.hero);
        await expect.poll(() => look(table.hero)).toEqual({ surprised: false, actions: 3, reactions: 1 });
    });

    test('MJ : activer un autre combattant finit le tour', async () => {
        await surprise(table.npc);
        await activate(gm, table.npc);
        await activate(gm, table.hero);
        await expect.poll(() => look(table.npc)).toMatchObject({ surprised: false, reactions: 0 });
        await expect.poll(messages).toBe(1);
    });

    for (const when of ['turnStart', 'roundStart', 'onlyManual']) {
        test(`MJ : le round suivant finit le tour (remise à zéro : ${when})`, async () => {
            await setting('refreshCombatantActionsWhen', when);
            await surprise(table.npc);
            await activate(gm, table.npc);
            await nextRound();
            await expect.poll(() => look(table.npc)).toMatchObject({ surprised: false });
            await gm.waitForTimeout(1000);
            // Au début du round, la réaction revient avec le round ; sinon elle reste prise.
            expect((await look(table.npc)).reactions).toBe(when === 'roundStart' ? 1 : 0);
            expect(await messages()).toBe(1);
        });
    }

    test('reçu pendant son tour : dure jusqu’à la fin du tour suivant', async () => {
        await activate(player, table.hero);
        await surprise(table.hero);
        await endTurnButton(player).click();
        await expect.poll(current).toBeNull();
        await gm.waitForTimeout(1000);
        expect((await look(table.hero)).surprised).toBe(true);
        await nextRound();
        await activate(player, table.hero);
        await endTurnButton(player).click();
        await expect.poll(() => look(table.hero)).toMatchObject({ surprised: false });
    });

    test('un retrait à la main rend la réaction', async () => {
        await surprise(table.npc);
        await expect.poll(() => look(table.npc)).toMatchObject({ reactions: 0 });
        await surprise(table.npc, false);
        await expect.poll(() => look(table.npc)).toMatchObject({ reactions: 1 });
    });

    test('boss : retiré à la fin du premier de ses deux tours, un seul message', async () => {
        await surprise(table.boss);
        await activate(gm, table.boss, 0);
        await activate(gm, table.boss, 1);
        await expect.poll(() => look(table.boss)).toMatchObject({ surprised: false });
        await nextRound();
        await gm.waitForTimeout(1000);
        expect(await messages()).toBe(1);
    });

    test('réglage désactivé : ni retrait, ni avertissement', async () => {
        await setting('conditionsApplyToActions', false);
        await surprise(table.hero);
        await row(player, table.hero).locator('[data-action="toggleSpeed"]').click();
        await activate(player, table.hero);
        await endTurnButton(player).click();
        await expect.poll(current).toBeNull();
        await gm.waitForTimeout(1000);
        expect((await look(table.hero)).surprised).toBe(true);
        expect(await speedWarnings(player).count()).toBe(0);
    });

    test('tour rapide : avertissement au bouton (joueur) et au menu (MJ), sans bloquer', async () => {
        const speed = (seat: Seat) =>
            gm.evaluate((id) => (game as any).combat.combatants.get(id).turnSpeed as string, seat.combatantIds[0]);

        await surprise(table.hero);
        await row(player, table.hero).locator('[data-action="toggleSpeed"]').click();
        await expect(speedWarnings(player)).toHaveCount(1);
        await expect.poll(() => speed(table.hero)).toBe('fast');

        await surprise(table.npc);
        await row(gm, table.npc).locator('.combatant-name').click({ button: 'right' });
        const label = await gm.evaluate(() => (game as any).i18n.localize('COSMERE.Combat.ToggleTurn') as string);
        await gm.locator('#context-menu li.context-item', { hasText: label }).click();
        await expect(speedWarnings(gm)).toHaveCount(1);
        await expect.poll(() => speed(table.npc)).toBe('fast');
    });
});
