// Déplacer son jeton, à son tour, plus loin que ce que ses actions permettent : au glissé et au clavier, « bloquer »
// coché et décoché. Un seul avertissement, aucune relance sans fin (issue #125 : la page se figeait en Foundry 14).
import type { Page } from '@playwright/test';
import { refill, walkSpeed } from './actions';
import { CHARACTER, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, type Session, settled } from './foundry';
import { closeWindows, dragToken, newFight, state, type Fight } from './play';

/** Au-delà, la relance ne finit pas. */
const MOVES_LIMIT = 10;

const tokenX = (page: Page) => page.evaluate(() => (game as any).scenes.active.tokens.contents[0].x as number);

/** Actions et marche restantes du combattant (préparation, par le MJ). */
const setRemaining = (gm: Page, fight: Fight, actions: number, walk: number) =>
    gm.evaluate(
        async ({ id, moduleId, actions, walk }) => {
            const combatant = (game as any).combat.combatants.get(id);
            const [base, ...others] = (globalThis as any).foundry.utils.deepClone(combatant.flags[moduleId].actionsAvailableGroups);
            await combatant.update({
                flags: {
                    [moduleId]: {
                        actionsAvailableGroups: [{ ...base, remaining: actions, used: base.max - actions }, ...others],
                        remainingMovementFromLastAction: { walk, swim: 0, fly: 0, blink: 0 },
                    },
                },
            });
        },
        { id: fight.combatantId, moduleId: MODULE_ID, actions, walk },
    );

/**
 * Compte, dans la page, les avertissements et les déplacements relancés. Une relance sans fin y est coupée par une erreur :
 * sans cela, la page figée bloquerait tout le banc au lieu de faire échouer l'essai.
 */
const watch = (page: Page) =>
    page.evaluate((limit) => {
        const win = globalThis as any;
        const proto = win.CONFIG.Token.documentClass.prototype;
        const { move } = proto;
        const { notifications } = win.ui;
        const { warn } = notifications;
        const own = Object.hasOwn(proto, 'move');
        const seen = { warnings: [] as string[], moves: 0 };
        proto.move = function (...args: unknown[]) {
            if (++seen.moves > limit) throw new Error('déplacement relancé sans fin');
            return move.apply(this, args);
        };
        notifications.warn = function (message: string, ...rest: unknown[]) {
            seen.warnings.push(message);
            return warn.call(this, message, ...rest);
        };
        win.caeWatch = {
            seen,
            stop() {
                if (own) proto.move = move;
                else delete proto.move;
                delete notifications.warn;
            },
        };
    }, MOVES_LIMIT);

const watched = (page: Page) =>
    page.evaluate(() => (globalThis as any).caeWatch.seen as { warnings: string[]; moves: number });

/**
 * Une case à droite au clavier (D : en Foundry 14, les flèches font défiler la vue), jeton sélectionné. La touche reste enfoncée 120 ms, comme sous un doigt : Foundry ne lit
 * la direction que 50 ms après l'appui, et ignore un appui à moins de 100 ms du précédent.
 */
async function pressRight(page: Page): Promise<void> {
    await page.evaluate(() => {
        const win = globalThis as any;
        win.document.activeElement?.blur();
        win.canvas.tokens.activate();
        win.canvas.tokens.placeables[0].control({ releaseOthers: true });
    });
    await page.keyboard.press('KeyD', { delay: 120 });
}

for (const role of ['MJ', 'joueur'] as const) {
    for (const block of [false, true]) {
        test.describe(`déplacement sans assez d’actions, en ${role}, ${block ? 'bloqué' : 'permis'}`, () => {
            let gm: Page;
            let page: Page;
            let session: Session;
            let fight: Fight;
            let speed: number;
            let start: number;
            let errorsBefore: number;

            test.beforeEach(async ({ gmSession, playerSession, reglages }) => {
                gm = gmSession.page;
                session = role === 'MJ' ? gmSession : playerSession;
                page = session.page;
                errorsBefore = moduleErrors(session).length + moduleErrors(gmSession).length;
                await reglages.poser(`${MODULE_ID}.blockMoveWithoutAction`, block);
                await refill(gm);
                // En pause, un joueur ne peut pas déplacer son jeton.
                await gm.evaluate(() => (game as any).togglePause(false, { broadcast: true }));
                fight = await newFight(gm, CHARACTER);
                await expect.poll(() => state(page, fight)).toMatchObject({ actions: 3, walk: 0 });
                speed = await walkSpeed(gm);
                start = await tokenX(gm);
                await closeWindows(page);
                await watch(page);
            });

            test.afterEach(async ({ gmSession }) => {
                await page.evaluate(() => (globalThis as any).caeWatch?.stop());
                await closeWindows(page);
                expect(moduleErrors(session).length + moduleErrors(gmSession).length).toBe(errorsBefore);
            });

            const remaining = async (actions: number, walk: number) => {
                await setRemaining(gm, fight, actions, walk);
                await expect.poll(() => state(page, fight)).toMatchObject({ actions, walk });
            };

            /** Un avertissement, et un seul, après le repos ; le jeton est à `squares` cases du départ. */
            const expectEnd = async (squares: number, actions: number, walk: number) => {
                await expect.poll(async () => (await watched(page)).warnings.length).toBeGreaterThan(0);
                await expect.poll(() => tokenX(gm)).toBe(start + squares * 100);
                await settled(page, gm);
                expect(await watched(page)).toMatchObject({ warnings: [expect.stringMatching(/movement/i)] });
                expect((await watched(page)).moves).toBeLessThanOrEqual(MOVES_LIMIT);
                expect(await tokenX(gm)).toBe(start + squares * 100);
                await expect.poll(() => state(gm, fight)).toMatchObject({ actions, walk });
            };

            test('glissé, ni action ni mouvement restants', async () => {
                await remaining(0, 0);
                await dragToken(page, 3);
                await expectEnd(block ? 0 : 3, 0, 0);
            });

            test('glissé, une action, plus loin que le reste et un Move', async () => {
                await remaining(1, 5);
                await dragToken(page, speed / 5 + 2);
                await expectEnd(block ? 0 : speed / 5 + 2, 0, speed + 5);
            });

            test('clavier, ni action ni mouvement restants', async () => {
                await remaining(0, 0);
                await pressRight(page);
                await expectEnd(block ? 0 : 1, 0, 0);
            });

            test('clavier, une action, case par case plus loin que le Move', async () => {
                await remaining(1, 0);
                for (let square = 1; square <= speed / 5; square++) {
                    await pressRight(page);
                    await expect.poll(() => tokenX(gm)).toBe(start + square * 100);
                    await expect.poll(() => state(page, fight)).toMatchObject({ actions: 0, walk: speed - square * 5 });
                }
                expect((await watched(page)).warnings).toEqual([]);
                await pressRight(page);
                await expectEnd(speed / 5 + (block ? 0 : 1), 0, 0);
            });
        });
    }
}
