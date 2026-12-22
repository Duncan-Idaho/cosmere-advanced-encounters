// Se relever de Prone : le bouton du suivi à la vraie souris, puis le déplacement, en MJ et en joueur.
import type { Page } from '@playwright/test';
import { SYSTEM_FULL_SPEED, systemAction } from './actions';
import { MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, settled } from './foundry';
import { closeWindows, dragToken, state, useAction, type Fight } from './play';
import { seatCombat, type Seat, type Table } from './tracker';

test.describe('se relever', () => {
    let gm: Page;
    let player: Page;
    let table: Table;
    let errorsBefore: number;

    const row = (page: Page, seat: Seat, index = 0) =>
        page.locator(`#combat li.combatant[data-combatant-id="${seat.combatantIds[index]}"]`);
    const button = (page: Page, seat: Seat, index = 0) => row(page, seat, index).locator('[data-action="standUp"]');

    const fight = (seat: Seat, index = 0): Fight => ({ combatantId: seat.combatantIds[index], actorId: '' });

    const setStatus = (seat: Seat, status: string, active = true) =>
        gm.evaluate(
            async ({ id, status, active }) => {
                await (game as any).combat.combatants.get(id).actor.toggleStatusEffect(status, { active });
            },
            { id: seat.combatantIds[0], status, active },
        );

    const look = (seat: Seat, index = 0) =>
        gm.evaluate(
            ({ id, moduleId }) => {
                const c = (game as any).combat.combatants.get(id);
                const flags = c.flags[moduleId];
                return {
                    prone: c.actor.statuses.has('prone') as boolean,
                    free: (flags.freeActionsUsed?.length ?? 0) as number,
                    penalty: (flags.standUpSpeedPenalty ?? 0) as number,
                };
            },
            { id: seat.combatantIds[index], moduleId: MODULE_ID },
        );

    const speed = (seat: Seat) =>
        gm.evaluate(
            (id) => (game as any).combat.combatants.get(id).actor.system.movement.walk.rate.value as number,
            seat.combatantIds[0],
        );

    const current = () => gm.evaluate(() => ((game as any).combat.combatant?.id ?? null) as string | null);

    const activate = async (page: Page, seat: Seat, index = 0) => {
        await row(page, seat, index).locator('[data-action="activateCombatant"]').click();
        await expect.poll(current).toBe(seat.combatantIds[index]);
        // Le début de tour, chez le MJ.
        await settled(gm);
    };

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

    const tokenX = (seat: Seat) => gm.evaluate((id) => (game as any).scenes.active.tokens.get(id).x as number, seat.tokenId);

    const clearStatuses = () =>
        gm.evaluate(async () => {
            for (const combatant of (game as any).combat?.combatants ?? []) {
                for (const status of [...combatant.actor.statuses]) {
                    await combatant.actor.toggleStatusEffect(status, { active: false });
                }
            }
        });

    test.beforeEach(async ({ gmSession, playerSession }) => {
        gm = gmSession.page;
        player = playerSession.page;
        errorsBefore = moduleErrors(gmSession).length + moduleErrors(playerSession).length;
        await gm.evaluate(() => (game as any).togglePause(false, { broadcast: true }));
        await clearStatuses();
        table = await seatCombat(gm, [player]);
        await clearStatuses();
    });

    test.afterEach(async ({ gmSession, playerSession }) => {
        await closeWindows(gm);
        await closeWindows(player);
        await clearStatuses();
        await setting('conditionsApplyToActions', true);
        await setting('refreshCombatantActionsWhen', 'turnStart');
        expect(moduleErrors(gmSession).length + moduleErrors(playerSession).length).toBe(errorsBefore);
    });

    for (const role of ['MJ', 'joueur'] as const) {
        for (const when of ['turnStart', 'onlyManual']) {
            test(`${role} : relevé, il se déplace de 5 de moins jusqu’à son tour suivant (${when})`, async () => {
                const page = role === 'MJ' ? gm : player;
                await setting('refreshCombatantActionsWhen', when);
                const full = await speed(table.hero);
                await activate(page, table.hero);
                await setStatus(table.hero, 'prone');
                await button(page, table.hero).click();
                await expect.poll(() => look(table.hero)).toEqual({ prone: false, free: 1, penalty: 5 });
                await expect(button(page, table.hero)).toHaveCount(0);

                await useAction(page, fight(table.hero), await systemAction(gm, SYSTEM_FULL_SPEED));
                await expect.poll(() => state(gm, fight(table.hero))).toMatchObject({ walk: full - 5 });
                const x = await tokenX(table.hero);
                await dragToken(page, 2, table.hero.tokenId);
                await expect.poll(() => tokenX(table.hero)).toBe(x + 200);
                await expect.poll(() => state(gm, fight(table.hero))).toMatchObject({ walk: full - 15 });

                await closeWindows(page);
                await nextRound();
                // La réduction dure jusqu'à son tour, pas jusqu'au round.
                expect((await look(table.hero)).penalty).toBe(5);
                await activate(page, table.hero);
                await expect.poll(() => look(table.hero)).toMatchObject({ penalty: 0 });
                const before = (await state(gm, fight(table.hero)))!.walk;
                if (when === 'onlyManual') return;
                await useAction(page, fight(table.hero), await systemAction(gm, SYSTEM_FULL_SPEED));
                await expect.poll(() => state(gm, fight(table.hero))).toMatchObject({ walk: before + full });
            });
        }
    }

    test('boss : un bouton, une action gratuite, réduction sur les deux lignes jusqu’au tour suivant', async () => {
        await activate(gm, table.boss, 0);
        await setStatus(table.boss, 'prone');
        await expect(button(gm, table.boss, 1)).toBeVisible();
        await button(gm, table.boss, 0).click();
        await expect.poll(() => look(table.boss, 0)).toEqual({ prone: false, free: 1, penalty: 5 });
        await expect.poll(() => look(table.boss, 1)).toEqual({ prone: false, free: 0, penalty: 5 });
        await expect(button(gm, table.boss, 1)).toHaveCount(0);
        await activate(gm, table.boss, 1);
        await expect.poll(() => look(table.boss, 0)).toMatchObject({ penalty: 0 });
        await expect.poll(() => look(table.boss, 1)).toMatchObject({ penalty: 0 });
    });

    for (const role of ['MJ', 'joueur'] as const) {
        test(`${role} : un autre module relève le combattant et lit sa vitesse par l’API, le suivi suit`, async () => {
            const page = role === 'MJ' ? gm : player;
            const full = await speed(table.hero);
            await activate(page, table.hero);
            await setStatus(table.hero, 'prone');
            await expect(button(page, table.hero)).toBeVisible();

            const seen = await page.evaluate(
                async ({ id, moduleId }) => {
                    const api = (game as any).modules.get(moduleId).api;
                    const c = (game as any).combat.combatants.get(id);
                    const read = () => [api.canStandUp(c), api.getSpeed(c, 'walk')];
                    const before = read();
                    const done = [await api.standUp(c), await api.standUp(c)];
                    // Lu aussitôt : la promesse est résolue une fois tout écrit.
                    const flags = c.flags[moduleId];
                    return { before, done, after: read(), free: flags.freeActionsUsed.length, penalty: flags.standUpSpeedPenalty };
                },
                { id: table.hero.combatantIds[0], moduleId: MODULE_ID },
            );
            expect(seen).toEqual({
                before: [true, Math.ceil(full / 2)],
                done: [true, false],
                after: [false, full - 5],
                free: 1,
                penalty: 5,
            });
            await expect(button(page, table.hero)).toHaveCount(0);

            // La vitesse lue est celle que l'action donne.
            await useAction(page, fight(table.hero), await systemAction(gm, SYSTEM_FULL_SPEED));
            await expect.poll(() => state(gm, fight(table.hero))).toMatchObject({ walk: full - 5 });
        });
    }

    test('visible pour le propriétaire et le MJ seulement ; caché ou sans effet sinon', async () => {
        await setStatus(table.npc, 'prone');
        await expect(button(gm, table.npc)).toBeVisible();
        await expect(button(player, table.npc)).toHaveCount(0);
        await setStatus(table.hero, 'prone');
        await expect(button(player, table.hero)).toBeVisible();

        await setStatus(table.hero, 'immobilized');
        await expect(button(player, table.hero)).toHaveCount(0);
        await setStatus(table.hero, 'immobilized', false);
        await expect(button(player, table.hero)).toBeVisible();

        // Retiré à la main : aucune réduction.
        await setStatus(table.hero, 'prone', false);
        await expect(button(player, table.hero)).toHaveCount(0);
        expect(await look(table.hero)).toMatchObject({ free: 0, penalty: 0 });

        await setting('conditionsApplyToActions', false);
        await setStatus(table.hero, 'prone');
        await settled(gm, player);
        await expect(button(player, table.hero)).toHaveCount(0);
    });
});
