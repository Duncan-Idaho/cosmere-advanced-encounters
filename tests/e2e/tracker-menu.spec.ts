// Tracker : le menu contextuel d'une ligne (vrai clic droit) et les infobulles de ses boutons, en MJ et en joueur.
import type { Page } from '@playwright/test';
import { GENERATION, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors } from './foundry';
import { seatCombat, type Seat, type Table } from './tracker';

test.describe('tracker : menu contextuel et infobulles', () => {
    let gm: Page;
    let player: Page;
    let table: Table;
    let errorsBefore: number;
    /** Avertissements de compatibilité de Foundry qui citent le module. */
    const warnings: string[] = [];

    const row = (page: Page, seat: Seat) => page.locator(`#combat li.combatant[data-combatant-id="${seat.combatantIds[0]}"]`);
    const items = (page: Page) => page.locator('#context-menu li.context-item');

    /** Échap seulement si le menu est ouvert : sinon il ouvre le menu du jeu. */
    const closeMenu = async (page: Page) => {
        if (await items(page).count()) await page.keyboard.press('Escape');
        await expect(items(page)).toHaveCount(0);
    };

    const openMenu = async (page: Page, seat: Seat) => {
        await closeMenu(page);
        await row(page, seat).locator('.combatant-name').click({ button: 'right' });
        await expect(items(page).first()).toBeVisible();
    };

    const localize = (page: Page, keys: string[]) =>
        page.evaluate((wanted) => wanted.map((key) => (game as any).i18n.localize(key) as string), keys);

    const texts = async (page: Page) => (await items(page).allInnerTexts()).map((t) => t.trim());

    const combatant = (seat: Seat) =>
        gm.evaluate((id) => {
            const c = (game as any).combat.combatants.get(id);
            return { speed: c.turnSpeed as string, activated: c.activated as boolean };
        }, seat.combatantIds[0]);

    const clickEntry = async (page: Page, seat: Seat, key: string) => {
        await openMenu(page, seat);
        const [label] = await localize(page, [key]);
        await items(page).filter({ hasText: label }).click();
    };

    test.beforeAll(({ gmSession, playerSession }) => {
        for (const { page } of [gmSession, playerSession]) {
            page.on('console', (message) => {
                const text = `${message.text()} ${message.location().url}`;
                if (/deprecated|compatibility/i.test(text) && text.includes(MODULE_ID)) warnings.push(text);
            });
        }
    });

    test.beforeEach(async ({ gmSession, playerSession }) => {
        gm = gmSession.page;
        player = playerSession.page;
        errorsBefore = moduleErrors(gmSession).length + moduleErrors(playerSession).length;
        table = await seatCombat(gm, [player]);
    });

    test.afterEach(async ({ gmSession, playerSession }) => {
        await closeMenu(gm);
        await closeMenu(player);
        expect(moduleErrors(gmSession).length + moduleErrors(playerSession).length).toBe(errorsBefore);
        expect(warnings).toEqual([]);
    });

    test('MJ : les entrées du module et du cœur, sans les entrées d’initiative', async () => {
        // Une initiative posée : sans le filtre, « Clear Initiative » serait proposée.
        await gm.evaluate((id) => (game as any).combat.combatants.get(id).update({ initiative: 12 }), table.npc.combatantIds[0]);
        await openMenu(gm, table.npc);

        const shown = await texts(gm);
        const [toggle, reset, remove, clear, reroll] = await localize(gm, [
            'COSMERE.Combat.ToggleTurn',
            'COSMERE.Combat.ResetActivation',
            // La V14 a renommé les clés des entrées du cœur.
            GENERATION >= 14 ? 'COMBATANT.ACTIONS.Remove' : 'COMBAT.CombatantRemove',
            GENERATION >= 14 ? 'COMBATANT.ACTIONS.Clear' : 'COMBAT.CombatantClear',
            GENERATION >= 14 ? 'COMBATANT.ACTIONS.Reroll' : 'COMBAT.CombatantReroll',
        ]);
        expect(shown.slice(0, 2)).toEqual([toggle, reset]);
        expect(shown).toContain(remove);
        expect(shown).not.toContain(clear);
        expect(shown).not.toContain(reroll);
    });

    test('MJ : les deux entrées du module agissent', async () => {
        const seat = table.npc;
        const { speed } = await combatant(seat);
        await clickEntry(gm, seat, 'COSMERE.Combat.ToggleTurn');
        await expect.poll(async () => (await combatant(seat)).speed).not.toBe(speed);

        await row(gm, seat).locator('[data-action="activateCombatant"]').click();
        await expect.poll(async () => (await combatant(seat)).activated).toBe(true);
        await clickEntry(gm, seat, 'COSMERE.Combat.ResetActivation');
        await expect.poll(async () => (await combatant(seat)).activated).toBe(false);
    });

    test('joueur : bascule la vitesse de son combattant par le menu', async () => {
        const seat = table.hero;
        const { speed } = await combatant(seat);
        await clickEntry(player, seat, 'COSMERE.Combat.ToggleTurn');
        await expect.poll(async () => (await combatant(seat)).speed).not.toBe(speed);
    });

    test('les boutons d’une ligne gardent leur infobulle', async () => {
        const hover = async (page: Page, action: string, label: string) => {
            await row(page, table.npc).locator(`[data-action="${action}"]`).hover();
            await expect(page.locator('#tooltip')).toHaveText(label);
        };
        await hover(gm, 'toggleHidden', 'Toggle Visibility');
        await hover(gm, 'toggleDefeated', 'Mark Defeated');
        await hover(gm, 'pingCombatant', 'Ping Token');
        await hover(player, 'panToCombatant', 'Pan to Combatant');
    });
});
