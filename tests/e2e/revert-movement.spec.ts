// Un déplacement annulé ne débite rien : `revertRecordedMovement`, scène affichée chez le MJ (sans elle, Foundry ne
// mesure aucun coût), et Ctrl+Z. Le déplacement lui-même est un glissé à la souris.
import type { Page } from '@playwright/test';
import { refill, SYSTEM_FULL_SPEED, systemAction, walkSpeed } from './actions';
import { expect, test } from './fixtures';
import { moduleErrors, settled } from './foundry';
import { closeWindows, dragToken, newFight, state, useAction, type Fight } from './play';

let fight: Fight;
let speed: number;
let errorsBefore: number;

const tokenX = (page: Page) => page.evaluate(() => (game as any).scenes.active.tokens.contents[0].x as number);

test.beforeEach(async ({ gmSession, playerSession }) => {
    const gm = gmSession.page;
    errorsBefore = moduleErrors(gmSession).length + moduleErrors(playerSession).length;
    await refill(gm);
    fight = await newFight(gm);
    speed = await walkSpeed(gm);
    await gm.evaluate(async () => {
        // En pause, un joueur ne peut pas déplacer son jeton.
        (game as any).togglePause(false, { broadcast: true });
        const scene = (game as any).scenes.active;
        if ((globalThis as any).canvas.scene?.id !== scene.id) await scene.view();
    });
});

test.afterEach(async ({ gmSession, playerSession }) => {
    await closeWindows(gmSession.page);
    await closeWindows(playerSession.page);
    expect(moduleErrors(gmSession).length + moduleErrors(playerSession).length).toBe(errorsBefore);
});

/** Ouvre le budget de marche par l'action du système, puis glisse le jeton de `squares` cases. */
async function walk(page: Page, gm: Page, squares: number): Promise<void> {
    await useAction(page, fight, await systemAction(gm, SYSTEM_FULL_SPEED));
    await expect.poll(() => state(page, fight)).toMatchObject({ walk: speed, actions: 2 });
    const start = await tokenX(gm);
    await dragToken(page, squares);
    await expect.poll(() => tokenX(gm)).toBe(start + squares * 100);
    await expect.poll(() => state(gm, fight)).toMatchObject({ walk: speed - squares * 5, actions: 2 });
}

/** Le MJ annule le dernier déplacement enregistré du jeton. */
async function revertLast(gm: Page): Promise<void> {
    await gm.evaluate(async () => {
        const token = (game as any).scenes.active.tokens.contents[0];
        await token.revertRecordedMovement(token.movementHistory.at(-1).movementId);
    });
}

test('revertRecordedMovement ne débite rien', async ({ gmSession, playerSession }) => {
    const gm = gmSession.page;
    const start = await tokenX(gm);
    await walk(playerSession.page, gm, 1);
    await revertLast(gm);
    await expect.poll(() => tokenX(gm)).toBe(start);
    await settled(gm, playerSession.page);
    await expect.poll(() => state(gm, fight)).toEqual({ walk: speed - 5, fly: 0, actions: 2, reactions: 1 });
});

// Budget restant inférieur au coût de l'annulation : un reste de moins de la moitié de la vitesse, puis rien.
for (const [label, squaresFor] of [
    ['entamé', (full: number) => Math.floor(full / 10) + 1],
    ['épuisé', (full: number) => full / 5],
] as const) {
    test(`budget ${label} : annuler plus que ce qui reste passe, sans dépenser d’action`, async ({ gmSession, playerSession }) => {
        const gm = gmSession.page;
        const start = await tokenX(gm);
        const squares = squaresFor(speed);
        await walk(playerSession.page, gm, squares);
        await revertLast(gm);
        await expect.poll(() => tokenX(gm)).toBe(start);
        await settled(gm, playerSession.page);
        await expect.poll(() => state(gm, fight)).toEqual({ walk: speed - squares * 5, fly: 0, actions: 2, reactions: 1 });
    });
}

test('Ctrl+Z après un déplacement ne débite rien', async ({ gmSession }) => {
    const gm = gmSession.page;
    const start = await tokenX(gm);
    await walk(gm, gm, 1);
    await gm.keyboard.press('Control+z');
    await expect.poll(() => tokenX(gm)).toBe(start);
    await settled(gm);
    await expect.poll(() => state(gm, fight)).toEqual({ walk: speed - 5, fly: 0, actions: 2, reactions: 1 });
});
