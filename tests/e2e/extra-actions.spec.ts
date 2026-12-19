// Actions en plus dans le tracker : couleur, gris une fois utilisées, infobulles. Souris réelle, en MJ puis en joueur.
// Les captures (test-results/captures/) n'emploient que des actions d'essai : aucun nom sous licence.
import type { Locator, Page } from '@playwright/test';
import { refill, testAction } from './actions';
import { CHARACTER, GENERATION, MODULE_ID } from './constants';
import { findContent, importContent } from './content';
import { expect, test } from './fixtures';
import { moduleErrors, type Session } from './foundry';
import { answerDialogs, closeWindows, newFight, useFromSheet, type Fight } from './play';

const NAME = 'Banc réserve';
const GUARD = 'Banc garde';
/** Action gratuite qui en déclenche une autre (voir triggered.spec.ts). */
const TRIGGERING = '448930eec0261822fc17e35c421718bb8eedf12c3266781b4b9d923a080effbf';
const TRIGGERED = 'fdc80749a2cc01563918ac086531c70e2aef678695ebacefd0c510778034ead8';

async function openRow(page: Page, fight: Fight): Promise<Locator> {
    const row = page.locator(`#combat li.combatant[data-combatant-id="${fight.combatantId}"]`);
    if (!(await row.isVisible())) await page.locator('#sidebar [data-tab="combat"]').first().click();
    await expect(row).toBeVisible();
    return row;
}

const reserve = (gm: Page, fight: Fight, name: string, type: 'act' | 'rea') =>
    gm.evaluate(
        async ({ id, moduleId, name, type }) => {
            const g = game as any;
            await g.modules.get(moduleId).api.addActionGroup(g.combat.combatants.get(id), { name, count: 1, filter: 'cae-e2e.reserved', type });
        },
        { id: fight.combatantId, moduleId: MODULE_ID, name, type },
    );

const style = (button: Locator) =>
    button.evaluate((node) => {
        const win = globalThis as any;
        const { color, filter, opacity } = win.getComputedStyle(node);
        return { color: color as string, filter: filter as string, opacity: Number(opacity) };
    });

/** Survole à la souris et rend le texte de l'infobulle. */
async function hover(page: Page, button: Locator): Promise<string> {
    await page.mouse.move(0, 0);
    await expect(page.locator('#tooltip.active')).toHaveCount(0);
    await button.hover();
    const tooltip = page.locator('#tooltip');
    await expect(tooltip).toHaveClass(/active/);
    return (await tooltip.innerText()).trim();
}

const scheme = (page: Page, value: 'light' | 'dark') =>
    page.evaluate(async (v) => {
        const settings = (game as any).settings;
        const current = settings.get('core', 'uiConfig');
        await settings.set('core', 'uiConfig', { ...current, colorScheme: { applications: v, interface: v } });
    }, value);

for (const role of ['MJ', 'joueur'] as const) {
    test.describe(`actions en plus dans le tracker, en ${role}`, () => {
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
            await gm.evaluate((moduleId) => (game.settings as any).set(moduleId, 'playersCanRestoreActions', true), MODULE_ID);
            await refill(gm);
            fight = await newFight(gm, CHARACTER);
            await expect.poll(() => page.evaluate((id) => !!(game as any).combat?.combatants.get(id), fight.combatantId)).toBe(true);
        });

        test.afterEach(async ({ gmSession }) => {
            await closeWindows(page);
            expect(moduleErrors(session).length + moduleErrors(gmSession).length).toBe(errorsBefore);
        });

        for (const kind of ['action', 'reaction'] as const) {
            test(`${kind} réservée : vive, puis grisée, puis vive une fois rendue`, async () => {
                const [type, name, label] = kind === 'action' ? (['act', NAME, 'action'] as const) : (['rea', GUARD, 'reaction'] as const);
                await reserve(gm, fight, name, type);
                const row = await openRow(page, fight);
                const reserved = row.locator(`button.${kind === 'action' ? 'actions' : 'reactions'}-reserved`);
                const ordinary = row.locator(`button.${kind === 'action' ? 'actions' : 'reactions'}-available:not(.cae-extra)`);
                const available = await style(reserved);
                expect(available.color).not.toBe((await style(ordinary)).color);
                expect(available.opacity).toBe(1);
                expect(await hover(page, reserved)).toBe(`Use reserved ${label}: ${name}`);

                await reserved.click();
                const used = row.locator('button.cae-reserved');
                await expect(used).toHaveCount(1);
                await expect(reserved).toHaveCount(0);
                const spent = await style(used);
                expect(spent.color).toBe(available.color);
                expect(spent.filter).toContain('saturate');
                expect(spent.opacity).toBeLessThan(1);
                expect(await hover(page, used)).toBe(`Restore used reserved ${label} (${name}): Manual Action`);

                await used.click();
                await expect(used).toHaveCount(0);
                await expect(reserved).toHaveCount(1);
                expect(await style(reserved)).toEqual(available);
            });
        }

        test('action comprise dans une autre : en couleur, grisée, nommée', async () => {
            test.skip(GENERATION !== 13, 'contenu des modules de règles : Foundry 13 seulement');
            const handbook = /^cosmere-rpg-(stormlight|mistborn)-handbook\./;
            const itemsBefore: string[] = await gm.evaluate((n) => (game as any).actors.getName(n).items.map((i: any) => i.id), CHARACTER);
            try {
                await importContent(gm, await findContent(gm, TRIGGERED, 'Item', handbook), TRIGGERED);
                const root = await importContent(gm, await findContent(gm, TRIGGERING, 'Item', handbook), TRIGGERING);
                await page.evaluate((id) => (globalThis as any).canvas.tokens.placeables.find((t: any) => t.actor?.id === id)?.control(), fight.actorId);
                await useFromSheet(page, fight, root.actionId);
                const row = await openRow(page, fight);
                const included = row.locator('button.cae-included');
                await answerDialogs(page, async () => (await included.count()) > 0);
                await closeWindows(page);
                await expect(included).toHaveCount(1);
                const spent = await style(included);
                expect(spent.filter).toContain('saturate');
                expect(spent.opacity).toBeLessThan(1);
                expect(spent.color).not.toBe((await style(row.locator('button.actions-available'))).color);
                const name = (await included.getAttribute('action-name'))!;
                expect(await hover(page, included)).toBe(`Restore action included in another one: ${name}`);
            } finally {
                await closeWindows(page);
                await gm.evaluate(
                    ({ name, keep }) => {
                        const actor = (game as any).actors.getName(name);
                        return actor.deleteEmbeddedDocuments('Item', actor.items.map((i: any) => i.id).filter((id: string) => !keep.includes(id)));
                    },
                    { name: CHARACTER, keep: itemsBefore },
                );
            }
        });
    });
}

test('captures : les trois cas, thèmes clair et sombre', async ({ gmSession }) => {
    const gm = gmSession.page;
    await closeWindows(gm);
    const fight = await newFight(gm, CHARACTER);
    await testAction(gm, 'cae-e2e-other');
    await reserve(gm, fight, NAME, 'act');
    await reserve(gm, fight, 'Banc réserve utilisée', 'act');
    await reserve(gm, fight, GUARD, 'rea');
    // Une action ordinaire, une réservée et une comprise dans une autre, déjà prises.
    await gm.evaluate(
        async ({ id, moduleId }) => {
            const combatant = (game as any).combat.combatants.get(id);
            const flags = combatant.flags[moduleId];
            const groups = flags.actionsAvailableGroups.map((g: any) =>
                g.name === 'Banc réserve utilisée' ? { ...g, remaining: 0, used: 1 } : g.name === 'base' ? { ...g, remaining: 2, used: 1 } : g);
            await combatant.update({
                [`flags.${moduleId}.actionsAvailableGroups`]: groups,
                [`flags.${moduleId}.actionsUsed`]: [
                    { cost: 1, name: 'Banc ordinaire', actionGroupUsedFromName: 'base' },
                    { cost: 1, name: 'Banc réservée', actionGroupUsedFromName: 'Banc réserve utilisée' },
                    { cost: 0, name: 'Banc comprise', actionGroupUsedFromName: 'base', included: true },
                ],
            });
        },
        { id: fight.combatantId, moduleId: MODULE_ID },
    );
    try {
        for (const theme of ['light', 'dark'] as const) {
            await scheme(gm, theme);
            const row = await openRow(gm, fight);
            await expect(row.locator('button.cae-included')).toHaveCount(1);
            await gm.mouse.move(0, 0);
            await row.screenshot({ path: `test-results/captures/actions-en-plus-${theme}.png` });
            await hover(gm, row.locator('button.cae-included'));
            await gm.screenshot({ path: `test-results/captures/infobulle-${theme}.png`, clip: await around(row) });
        }
    } finally {
        await scheme(gm, 'dark');
    }
});

/** Zone de la ligne, avec la place de l'infobulle autour. */
async function around(row: Locator) {
    const box = (await row.boundingBox())!;
    const left = Math.max(box.x - 250, 0);
    const top = Math.max(box.y - 60, 0);
    return { x: left, y: top, width: box.x - left + box.width, height: box.height + 120 };
}
