// Les états et le budget de déplacement : action jouée depuis la fiche et jeton glissé à la vraie souris.
import type { Page } from '@playwright/test';
import { refill, SYSTEM_FULL_SPEED, systemAction, walkSpeed } from './actions';
import { CHARACTER, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, type Session } from './foundry';
import { closeWindows, newFight, state, useAction, type Fight } from './play';

/** Le personnage sert aux autres bancs : aucun état ne doit lui rester. */
async function clearStatuses(gm: Page): Promise<void> {
    await gm.evaluate(async (name) => {
        const actor = (game as any).actors.getName(name);
        for (const status of [...actor.statuses]) await actor.toggleStatusEffect(status, { active: false });
    }, CHARACTER);
}

/** Pose ou retire un état sur l'acteur du combattant (préparation, par le MJ). */
async function setStatus(gm: Page, fight: Fight, status: string, active: boolean): Promise<void> {
    await gm.evaluate(
        async ({ id, status, active }) => {
            await (game as any).combat.combatants.get(id).actor.toggleStatusEffect(status, { active });
        },
        { id: fight.combatantId, status, active },
    );
}

const tokenX = (page: Page) => page.evaluate(() => (game as any).scenes.active.tokens.contents[0].x as number);

/** Glisse le jeton de `squares` cases vers la droite, à la souris. */
async function dragToken(page: Page, squares: number): Promise<void> {
    await closeWindows(page);
    // La fiche, restée ouverte après l'action, recouvre le canevas.
    await page.evaluate(async () => {
        await (game as any).combat.combatant.actor.sheet.close();
    });
    const points = await page.evaluate(async (squares) => {
        const win = globalThis as any;
        const token = win.canvas.tokens.placeables[0];
        await win.canvas.animatePan({ x: token.center.x + 200, y: token.center.y, scale: 1, duration: 0 });
        win.canvas.tokens.activate();
        const client = (x: number, y: number) => win.canvas.clientCoordinatesFromCanvas({ x, y });
        const { x, y } = token.center;
        return { from: client(x, y), to: client(x + squares * win.canvas.grid.size, y) };
    }, squares);
    // Canevas sans carte graphique, quelques images par seconde : le survol et la fin du geste les attendent.
    // Le traitement de l'appui y dépasse les 500 ms de l'« appui long », qui annulerait le glissé : délai allongé.
    await page.evaluate(() => {
        (globalThis as any).foundry.canvas.interaction.MouseInteractionManager.LONG_PRESS_DURATION_MS = 60_000;
    });
    const pause = () => page.waitForTimeout(700);
    await page.mouse.move(points.from.x, points.from.y);
    await pause();
    await page.mouse.down();
    await page.mouse.move((points.from.x + points.to.x) / 2, points.to.y, { steps: 3 });
    await pause();
    await page.mouse.move(points.to.x, points.to.y, { steps: 3 });
    await pause();
    await page.mouse.up();
}

const warning = (page: Page) => page.locator('.notification.warning', { hasText: /movement/i });

for (const role of ['MJ', 'joueur'] as const) {
    test.describe(`états, en ${role}`, () => {
        let gm: Page;
        let page: Page;
        let session: Session;
        let fight: Fight;
        let speed: number;
        let errorsBefore: number;

        test.beforeEach(async ({ gmSession, playerSession }) => {
            gm = gmSession.page;
            session = role === 'MJ' ? gmSession : playerSession;
            page = session.page;
            errorsBefore = moduleErrors(session).length + moduleErrors(gmSession).length;
            await refill(gm);
            // En pause, un joueur ne peut pas déplacer son jeton.
            await gm.evaluate(() => (game as any).togglePause(false, { broadcast: true }));
            await clearStatuses(gm);
            fight = await newFight(gm, CHARACTER);
            await expect.poll(() => state(page, fight)).toMatchObject({ actions: 3, walk: 0 });
            speed = await walkSpeed(gm);
            await gm.evaluate(() => (globalThis as any).ui.notifications.clear());
            await page.evaluate(() => (globalThis as any).ui.notifications.clear());
        });

        test.afterEach(async ({ gmSession }) => {
            await closeWindows(page);
            await clearStatuses(gmSession.page);
            expect(moduleErrors(session).length + moduleErrors(gmSession).length).toBe(errorsBefore);
        });

        test('Slowed : moitié au pied supérieur, et le jeton le dépense', async () => {
            const half = Math.ceil(speed / 2);
            await setStatus(gm, fight, 'slowed', true);
            await useAction(page, fight, await systemAction(gm, SYSTEM_FULL_SPEED));
            await expect.poll(() => state(gm, fight)).toMatchObject({ walk: half, actions: 2 });
            const x = await tokenX(gm);
            await dragToken(page, 2);
            await expect.poll(() => tokenX(gm)).toBe(x + 200);
            await expect.poll(() => state(gm, fight)).toMatchObject({ walk: half - 10, actions: 2 });
        });

        test('état posé en plein tour : reste divisé une fois, rien rendu, pas deux fois', async () => {
            const half = Math.ceil(speed / 2);
            await useAction(page, fight, await systemAction(gm, SYSTEM_FULL_SPEED));
            await expect.poll(() => state(gm, fight)).toMatchObject({ walk: speed });
            await setStatus(gm, fight, 'slowed', true);
            await expect.poll(() => state(page, fight)).toMatchObject({ walk: half });
            await setStatus(gm, fight, 'slowed', false);
            await setStatus(gm, fight, 'prone', true);
            await gm.waitForTimeout(1000);
            await expect.poll(() => state(gm, fight)).toMatchObject({ walk: half });
            await setStatus(gm, fight, 'immobilized', true);
            await expect.poll(() => state(page, fight)).toMatchObject({ walk: 0, actions: 2 });
        });

        test('Immobilized, action Move automatique : avertissement, aucune action dépensée', async () => {
            await setStatus(gm, fight, 'immobilized', true);
            const x = await tokenX(gm);
            await dragToken(page, 1);
            // Le temps qu'une action automatique soit décomptée.
            await page.waitForTimeout(3000);
            await expect.poll(() => state(gm, fight)).toMatchObject({ walk: 0, actions: 3 });
            // Réglage par défaut : avertir, sans bloquer.
            await expect.poll(() => tokenX(gm)).toBe(x + 100);
            await expect(warning(page).first()).toBeVisible();
        });
    });
}

test('boss : le reste de chaque combattant lié est divisé une seule fois', async ({ gmSession, playerSession }) => {
    void playerSession;
    const gm = gmSession.page;
    const errorsBefore = moduleErrors(gmSession).length;
    const name = 'Boss essai';
    await gm.evaluate(async (name) => {
        const win = globalThis as any;
        if (!(game as any).actors.getName(name)) await win.Actor.create({ name, type: 'adversary', system: { role: 'boss' } });
    }, name);
    const fight = await newFight(gm, name);
    const budgets = () =>
        gm.evaluate(
            (moduleId) => (game as any).combat.combatants.map((c: any) => c.getFlag(moduleId, 'remainingMovementFromLastAction')?.walk),
            MODULE_ID,
        );
    await expect.poll(async () => (await budgets()).length).toBe(2);
    await gm.evaluate(async (moduleId) => {
        for (const combatant of (game as any).combat.combatants) {
            await combatant.setFlag(moduleId, 'remainingMovementFromLastAction', { walk: 25, swim: 0, fly: 0, blink: 0 });
        }
    }, MODULE_ID);
    await setStatus(gm, fight, 'slowed', true);
    await expect.poll(budgets).toEqual([13, 13]);
    await setStatus(gm, fight, 'prone', true);
    await gm.waitForTimeout(1000);
    await expect.poll(budgets).toEqual([13, 13]);
    expect(moduleErrors(gmSession).length).toBe(errorsBefore);
});
