// Un déplacement que Foundry découpe (bord d'une région à comportement, point de passage posé en glissant) : le module,
// qui le refuse puis le relance, va jusqu'au bout et compte le trajet fait (issue #133).
import type { Page } from '@playwright/test';
import { refill, walkSpeed } from './actions';
import { CHARACTER, MARK, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, type Session, settled } from './foundry';
import { closeWindows, dragToken, newFight, state, type Fight } from './play';

/** Le jeton part de x = 500 (une case : 100 px, 5 pieds). */
const START = 500;

/** La position enregistrée : `x` suit l'animation du jeton. */
const tokenX = (page: Page) => page.evaluate(() => (game as any).scenes.active.tokens.contents[0]._source.x as number);

/** Région rectangulaire sur la ligne du jeton, avec un comportement. */
const createRegion = (gm: Page, x: number, width: number, behavior: object) =>
    gm.evaluate(
        async ({ x, width, behavior, mark }) => {
            await (game as any).scenes.active.createEmbeddedDocuments('Region', [
                { name: 'Banc', flags: mark, shapes: [{ type: 'rectangle', x, y: 400, width, height: 300 }], behaviors: [behavior] },
            ]);
        },
        { x, width, behavior, mark: MARK },
    );

/** Un comportement qui ne fait rien, abonné à la sortie : Foundry coupe le déplacement au bord de sa région. */
const ON_EXIT = { type: 'executeScript', system: { events: ['tokenExit'], source: '' } };

const clearRegions = (gm: Page) =>
    gm.evaluate(async () => {
        const scene = (game as any).scenes.active;
        await scene.deleteEmbeddedDocuments('Region', scene.regions.map((r: any) => r.id));
    });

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

for (const role of ['MJ', 'joueur'] as const) {
    test.describe(`déplacement découpé, en ${role}`, () => {
        let gm: Page;
        let page: Page;
        let session: Session;
        let fight: Fight;
        let speed: number;
        let errorsBefore: number;

        test.beforeEach(async ({ gmSession, playerSession, reglages }) => {
            gm = gmSession.page;
            session = role === 'MJ' ? gmSession : playerSession;
            page = session.page;
            errorsBefore = moduleErrors(session).length + moduleErrors(gmSession).length;
            await reglages.poser(`${MODULE_ID}.blockMoveWithoutAction`, false);
            await refill(gm);
            await gm.evaluate(() => (game as any).togglePause(false, { broadcast: true }));
            await clearRegions(gm);
            fight = await newFight(gm, CHARACTER);
            await expect.poll(() => state(page, fight)).toMatchObject({ actions: 3, walk: 0 });
            speed = await walkSpeed(gm);
            await closeWindows(page);
        });

        test.afterEach(async ({ gmSession }) => {
            await clearRegions(gmSession.page);
            await gmSession.page.evaluate(() => (game as any).togglePause(false, { broadcast: true }));
            await closeWindows(page);
            expect(moduleErrors(session).length + moduleErrors(gmSession).length).toBe(errorsBefore);
        });

        const remaining = async (actions: number, walk: number) => {
            await setRemaining(gm, fight, actions, walk);
            await expect.poll(() => state(page, fight)).toMatchObject({ actions, walk });
        };

        /** Le jeton est à `squares` cases du départ et y reste ; le combattant a ces actions et cette marche. */
        const expectEnd = async (squares: number, actions: number, walk: number) => {
            await expect.poll(() => tokenX(gm)).toBe(START + squares * 100);
            await settled(page, gm);
            expect(await tokenX(gm)).toBe(START + squares * 100);
            await expect.poll(() => state(gm, fight)).toMatchObject({ actions, walk });
        };

        test('hors d’une région, ni action ni mouvement : relancé libre jusqu’au bout', async () => {
            await createRegion(gm, 400, 300, ON_EXIT);
            await remaining(0, 0);
            await dragToken(page, 4);
            await expectEnd(4, 0, 0);
        });

        test('hors d’une région, après l’action Move : jusqu’au bout, le trajet compté une fois', async () => {
            await createRegion(gm, 400, 300, ON_EXIT);
            await remaining(1, 0);
            await dragToken(page, 4);
            await expectEnd(4, 0, speed - 20);
        });

        test('reste suffisant pour le premier tronçon seulement : action Move, le trajet compté une fois', async () => {
            await createRegion(gm, 400, 300, ON_EXIT);
            await remaining(1, 10);
            await dragToken(page, 4);
            await expectEnd(4, 0, 10 + speed - 20);
        });

        test('reste suffisant pour le trajet : rien à relancer, le trajet compté une fois', async () => {
            await createRegion(gm, 400, 300, ON_EXIT);
            await remaining(1, 25);
            await dragToken(page, 4);
            await expectEnd(4, 1, 5);
        });

        test('avec un point de passage posé en glissant : relancé libre jusqu’au bout', async () => {
            await remaining(0, 0);
            await dragToken(page, 4, undefined, { waypoint: true });
            await expectEnd(4, 0, 0);
        });
    });
}

test.describe('déplacement découpé, comportement qui arrête', () => {
    test('la pause à l’entrée d’une région arrête toujours le jeton relancé', async ({ gmSession, playerSession }) => {
        const gm = gmSession.page;
        const page = playerSession.page;
        await refill(gm);
        await gm.evaluate(() => (game as any).togglePause(false, { broadcast: true }));
        await clearRegions(gm);
        const fight = await newFight(gm, CHARACTER);
        await closeWindows(page);
        await createRegion(gm, 400, 300, ON_EXIT);
        await createRegion(gm, 800, 200, { type: 'pauseGame' });
        await setRemaining(gm, fight, 0, 0);
        await expect.poll(() => state(page, fight)).toMatchObject({ actions: 0, walk: 0 });
        try {
            await dragToken(page, 4);
            await expect.poll(() => gm.evaluate(() => (game as any).paused)).toBe(true);
            await settled(page, gm);
            // Passé la première région, arrêté à l'entrée de la seconde.
            expect(await tokenX(gm)).toBeGreaterThan(START + 200);
            expect(await tokenX(gm)).toBeLessThan(START + 400);
        } finally {
            await clearRegions(gm);
            await gm.evaluate(() => (game as any).togglePause(false, { broadcast: true }));
        }
    });
});
