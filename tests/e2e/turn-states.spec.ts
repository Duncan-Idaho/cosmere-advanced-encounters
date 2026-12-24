// Surprised et Unconscious : tour lent, tour rapide marqué, actions et reprise de conscience.
// Vraie souris, depuis le suivi et la fiche, en MJ et en joueur.
import type { Page } from '@playwright/test';
import { refill, testAction } from './actions';
import { CHARACTER, GENERATION, MODULE_ID } from './constants';
import { findContent, importContent } from './content';
import { expect, test } from './fixtures';
import { moduleErrors, settled } from './foundry';
import { closeWindows, answerDialogs, state, useAction, useFromSheet, type Fight } from './play';
import { seatCombat, type Seat, type Table } from './tracker';
import { sha256Hex } from '../../src/module/movement/sha256';

const HANDBOOK = /^cosmere-rpg-stormlight-handbook\./;
/** Empreinte d'un `system.id` pour la liste d'Unconscious (voir `src/module/turn-states.ts`). */
const unconsciousKey = (systemId: string) => sha256Hex(`cosmere-advanced-encounters/unconscious:${systemId}`);
/** Les empreintes des deux actions permises (celle d'une action de 2 actions d'abord, puis l'action gratuite). */
const ALLOWED = [
    '5eb985afd04fa71b9dd53efbea01451eb34b3e1df1f4b14b5effecbe6e372912',
    '0e86b81676ecf4ab89282444e499070414a560fd9cafe5310e017ca07c43abe2',
];

test.describe('Surprised et Unconscious', () => {
    let gm: Page;
    let player: Page;
    let table: Table;
    let errorsBefore: number;

    const row = (page: Page, seat: Seat, index = 0) =>
        page.locator(`#combat li.combatant[data-combatant-id="${seat.combatantIds[index]}"]`);
    const speedControl = (page: Page, seat: Seat, index = 0) =>
        row(page, seat, index).locator('.combatant-turn-speed-control');
    const fight = (seat: Seat, index = 0): Fight => ({ combatantId: seat.combatantIds[index], actorId: '' });

    const setStatus = (seat: Seat, status: string, active = true, index = 0) =>
        gm.evaluate(
            async ({ id, status, active }) => {
                await (game as any).combat.combatants.get(id).actor.toggleStatusEffect(status, { active });
            },
            { id: seat.combatantIds[index], status, active },
        );

    const speedOf = (seat: Seat, index = 0) =>
        gm.evaluate((id) => (game as any).combat.combatants.get(id).turnSpeed as string, seat.combatantIds[index]);

    const setting = (key: string, value: unknown) =>
        gm.evaluate(({ moduleId, k, v }) => (game.settings as any).set(moduleId, k, v), {
            moduleId: MODULE_ID,
            k: key,
            v: value,
        });

    const current = () => gm.evaluate(() => ((game as any).combat.combatant?.id ?? null) as string | null);

    /** Donne le tour par le bouton de la ligne. */
    const activate = async (page: Page, seat: Seat, index = 0) => {
        await row(page, seat, index).locator('[data-action="activateCombatant"]').click();
        await expect.poll(current).toBe(seat.combatantIds[index]);
        // Le début de tour, chez le MJ.
        await settled(gm);
    };

    /** Choisit le tour rapide à la souris, sur la ligne de la page. */
    const clickSpeed = (page: Page, seat: Seat) => row(page, seat).locator('[data-action="toggleSpeed"]').click();

    const speedWarnings = (page: Page, who: RegExp) => page.locator('.notification', { hasText: who });

    /** Les avertissements d'une page, relevés dès leur envoi (la bulle disparaît avant la fin d'une action). */
    const watchWarnings = (page: Page) =>
        page.evaluate(() => {
            const g = globalThis as any;
            g.__caeWarnings = [];
            const notifications = g.ui.notifications;
            if (notifications.__caeWrapped) return;
            const warn = notifications.warn.bind(notifications);
            notifications.warn = (message: unknown, ...rest: unknown[]) => {
                g.__caeWarnings.push(String(message));
                return warn(message, ...rest);
            };
            notifications.__caeWrapped = true;
        });
    const warningCount = (page: Page, who: RegExp) =>
        page.evaluate(
            ({ source }) => ((globalThis as any).__caeWarnings as string[]).filter((m) => new RegExp(source).test(m)).length,
            { source: who.source },
        );

    test.beforeEach(async ({ gmSession, playerSession }) => {
        gm = gmSession.page;
        player = playerSession.page;
        await gm.evaluate(async () => {
            const g = globalThis as any;
            for (const name of ['Banc boss', 'Banc PNJ du MJ', 'Banc PNJ confié', 'Personnage démo']) {
                const actor = g.game.actors.getName(name);
                for (const status of [...(actor?.statuses ?? [])]) await actor.toggleStatusEffect(status, { active: false });
            }
            await g.game.messages.documentClass.deleteDocuments([], { deleteAll: true });
        });
        await setting('conditionsApplyToActions', true);
        await setting('checkActionUsability', 'warn');
        for (const page of [gm, player]) await page.evaluate(() => (globalThis as any).ui.notifications.clear());
        errorsBefore = moduleErrors(gmSession).length + moduleErrors(playerSession).length;
        table = await seatCombat(gm, [player]);
    });

    test.afterEach(async ({ gmSession, playerSession }) => {
        await closeWindows(gm);
        await closeWindows(player);
        await setting('conditionsApplyToActions', true);
        await setting('checkActionUsability', 'warn');
        expect(moduleErrors(gmSession).length + moduleErrors(playerSession).length).toBe(errorsBefore);
    });

    for (const [status, label] of [
        ['surprised', 'Surprised: no fast turn'],
        ['unconscious', 'Unconscious: always a slow turn'],
    ] as const) {
        test(`${status} avant d’avoir joué : tour lent, icône du tour rapide marquée, retour à la normale ensuite`, async () => {
            await clickSpeed(player, table.hero);
            await expect.poll(() => speedOf(table.hero)).toBe('fast');
            await expect(speedControl(player, table.hero)).not.toHaveClass(/cae-fast-forbidden/);

            await setStatus(table.hero, status);
            await expect.poll(() => speedOf(table.hero)).toBe('slow');
            for (const page of [gm, player]) {
                await expect(speedControl(page, table.hero)).toHaveClass(/cae-fast-forbidden/);
                await expect(speedControl(page, table.hero)).toHaveAttribute('data-tooltip', label);
            }

            await setStatus(table.hero, status, false);
            for (const page of [gm, player]) {
                await expect(speedControl(page, table.hero)).not.toHaveClass(/cae-fast-forbidden/);
            }
        });
    }

    test('MJ : un PNJ rapide qui reçoit Surprised avant son tour passe en tour lent', async () => {
        await clickSpeed(gm, table.npc);
        await expect.poll(() => speedOf(table.npc)).toBe('fast');
        await setStatus(table.npc, 'surprised');
        await expect.poll(() => speedOf(table.npc)).toBe('slow');
    });

    test.describe('boss Unconscious : il perd son tour rapide, il garde le lent', () => {
        let fast: number;
        let slow: number;

        test.beforeEach(async () => {
            const speeds = [await speedOf(table.boss, 0), await speedOf(table.boss, 1)];
            fast = speeds.indexOf('fast');
            slow = speeds.indexOf('slow');
            expect([fast, slow].sort()).toEqual([0, 1]);
            await setStatus(table.boss, 'unconscious');
        });

        test('la ligne rapide est marquée, avec une infobulle ; la lente non ; les deux restent', async () => {
            for (const page of [gm, player]) {
                await expect(row(page, table.boss, fast)).toHaveClass(/cae-fast-lost/);
                await expect(row(page, table.boss, fast).locator('.combatant-turn-finish-control')).toHaveAttribute(
                    'data-tooltip',
                    'Unconscious: always a slow turn',
                );
                await expect(row(page, table.boss, slow)).not.toHaveClass(/cae-fast-lost/);
            }
            expect([await speedOf(table.boss, fast), await speedOf(table.boss, slow)]).toEqual(['fast', 'slow']);
            await setStatus(table.boss, 'unconscious', false);
            await expect(row(gm, table.boss, fast)).not.toHaveClass(/cae-fast-lost/);
        });

        test('activer la ligne rapide : averti, et refusé seulement avec « block »', async () => {
            await watchWarnings(gm);
            await row(gm, table.boss, fast).locator('[data-action="activateCombatant"]').click();
            await expect.poll(current).toBe(table.boss.combatantIds[fast]);
            expect(await warningCount(gm, /cannot take a fast turn/)).toBe(1);

            await gm.locator('#combat button[data-action="nextRound"]').click();
            await expect.poll(current).toBeNull();
            await setting('checkActionUsability', 'block');
            await row(gm, table.boss, fast).locator('[data-action="activateCombatant"]').click();
            await expect.poll(() => warningCount(gm, /cannot take a fast turn/)).toBe(2);
            await settled(gm, player);
            expect(await current()).toBeNull();
            // La ligne lente reste jouable
            await activate(gm, table.boss, slow);
        });
    });

    test('début de round : Unconscious resté et tour rapide choisi, il redevient lent', async () => {
        await clickSpeed(player, table.hero);
        await expect.poll(() => speedOf(table.hero)).toBe('fast');
        await activate(player, table.hero);
        await setStatus(table.hero, 'unconscious');
        await settled(gm, player);
        expect(await speedOf(table.hero)).toBe('fast');
        await gm.locator('#combat button[data-action="nextRound"]').click();
        await expect.poll(() => speedOf(table.hero)).toBe('slow');
    });

    test('après avoir joué : rien ne change, l’icône est marquée', async () => {
        await clickSpeed(player, table.hero);
        await expect.poll(() => speedOf(table.hero)).toBe('fast');
        await activate(player, table.hero);
        await setStatus(table.hero, 'surprised');
        await expect(speedControl(player, table.hero)).toHaveClass(/cae-fast-forbidden/);
        await settled(gm, player);
        expect(await speedOf(table.hero)).toBe('fast');
    });

    test('joueur : le choix du tour rapide avertit, et reste possible', async () => {
        await setStatus(table.hero, 'unconscious');
        await clickSpeed(player, table.hero);
        await expect(speedWarnings(player, /cannot take a fast turn/)).toHaveCount(1);
        await expect.poll(() => speedOf(table.hero)).toBe('fast');
    });

    test('réglage « block » : le joueur est refusé, le MJ aussi', async () => {
        await setting('checkActionUsability', 'block');
        await setStatus(table.hero, 'surprised');
        await setStatus(table.npc, 'unconscious');
        await clickSpeed(player, table.hero);
        await expect(speedWarnings(player, /cannot take a fast turn/)).toHaveCount(1);
        await clickSpeed(gm, table.npc);
        await expect(speedWarnings(gm, /cannot take a fast turn/)).toHaveCount(1);
        await settled(gm, player);
        expect(await speedOf(table.hero)).toBe('slow');
        expect(await speedOf(table.npc)).toBe('slow');
    });

    test('réglage des états désactivé : ni tour lent, ni marque, ni avertissement', async () => {
        await setting('conditionsApplyToActions', false);
        await clickSpeed(player, table.hero);
        await expect.poll(() => speedOf(table.hero)).toBe('fast');
        await setStatus(table.hero, 'unconscious');
        await settled(gm, player);
        expect(await speedOf(table.hero)).toBe('fast');
        await expect(speedControl(player, table.hero)).not.toHaveClass(/cae-fast-forbidden/);
    });

    test.describe('Unconscious et les actions', () => {
        test.skip(GENERATION !== 13, 'contenu des modules de règles : Foundry 13 seulement');

        let allowedId: string;
        let otherId: string;

        test.beforeEach(async () => {
            await refill(gm);
            const found = await findContent(gm, ALLOWED[0], 'Item', HANDBOOK, unconsciousKey);
            allowedId = (await importContent(gm, found, ALLOWED[0], unconsciousKey)).actionId;
            otherId = await testAction(gm, 'cae-e2e-unconscious');
            await setStatus(table.hero, 'unconscious');
            await activate(player, table.hero);
            await watchWarnings(player);
        });

        const UNCONSCIOUS_ACTION = /Unconscious and cannot use/;

        test('un autre module lit par l’API quelle action est interdite, sans avertissement', async () => {
            const read = () =>
                player.evaluate(
                    ({ id, moduleId, items }) => {
                        const { actor } = (game as any).combat.combatants.get(id);
                        const api = (game as any).modules.get(moduleId).api;
                        return items.map((item) => api.getForbiddingStatus(actor, actor.items.get(item)) as string | null);
                    },
                    { id: table.hero.combatantIds[0], moduleId: MODULE_ID, items: [allowedId, otherId] },
                );
            expect(await read()).toEqual([null, 'unconscious']);
            expect(await warningCount(player, UNCONSCIOUS_ACTION)).toBe(0);
            await setStatus(table.hero, 'unconscious', false);
            await expect.poll(read).toEqual([null, null]);
        });

        test('l’action permise passe sans avertissement', async () => {
            await setting('checkActionUsability', 'block');
            await useAction(player, fight(table.hero), allowedId);
            expect(await warningCount(player, UNCONSCIOUS_ACTION)).toBe(0);
        });

        test('une autre action : avertie, et utilisée avec « warn »', async () => {
            await useAction(player, fight(table.hero), otherId);
            expect(await warningCount(player, UNCONSCIOUS_ACTION)).toBe(1);
        });

        test('une autre action : refusée avec « block »', async () => {
            await setting('checkActionUsability', 'block');
            const before = await state(player, fight(table.hero));
            await useFromSheet(player, fight(table.hero), otherId);
            await expect.poll(() => warningCount(player, UNCONSCIOUS_ACTION)).toBe(1);
            await answerDialogs(player, async () => true);
            await settled(gm, player);
            expect(await state(player, fight(table.hero))).toEqual(before);
        });

        test('une autre action : libre avec « none »', async () => {
            await setting('checkActionUsability', 'none');
            await useAction(player, fight(table.hero), otherId);
            expect(await warningCount(player, UNCONSCIOUS_ACTION)).toBe(0);
        });
    });

    for (const role of ['joueur', 'MJ'] as const) {
        test(`${role} : reprendre conscience à la fin du tour, Prone reste, santé 0 → 1`, async () => {
            const page = role === 'MJ' ? gm : player;
            await gm.evaluate(async (name) => {
                const actor = (game as any).actors.getName(name);
                await actor.update({ 'system.resources.hea.value': 0 });
                await actor.toggleStatusEffect('prone', { active: true });
                await actor.toggleStatusEffect('unconscious', { active: true });
            }, CHARACTER);
            await activate(player, table.hero);
            await player.locator('#combat button[data-action="nextTurn"]').click();
            await expect.poll(current).toBeNull();

            await page.locator('#sidebar-tabs [data-tab="chat"]').click();
            const button = page.locator('#chat .cae-wake-up');
            await expect(button).toHaveCount(1);
            await expect(page.locator('#chat .chat-message', { hasText: 'regain consciousness' })).toHaveCount(1);
            await button.click();

            await expect
                .poll(() =>
                    gm.evaluate((name) => {
                        const actor = (game as any).actors.getName(name);
                        return {
                            unconscious: actor.statuses.has('unconscious') as boolean,
                            prone: actor.statuses.has('prone') as boolean,
                            health: actor.system.resources.hea.value as number,
                        };
                    }, CHARACTER),
                )
                .toEqual({ unconscious: false, prone: true, health: 1 });
        });
    }

    test('un PNJ Unconscious n’a pas de message de reprise de conscience', async () => {
        await setStatus(table.npc, 'unconscious');
        await activate(gm, table.npc);
        await activate(gm, table.ward);
        await settled(gm, player);
        expect(await gm.evaluate(() => (game as any).messages.filter((m: any) => m.content.includes('cae-wake-up')).length)).toBe(0);
    });
});
