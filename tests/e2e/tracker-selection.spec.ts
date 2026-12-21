// Tracker : le clic sur une ligne sélectionne le jeton, et le jeton est sélectionné au début de son tour.
// Vraie souris, en MJ et en joueur : un PJ, un PNJ géré par le MJ, un PNJ confié à un joueur et un boss (deux
// lignes). Les jetons des adversaires sont non liés, comme ceux d'un bestiaire importé tel quel.
import type { Locator, Page } from '@playwright/test';
import { MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, nextFrames, settled } from './foundry';
import { seatCombat, type Seat, type Table } from './tracker';

/** Plus long que l'attente du double-clic du module (250 ms, DOUBLE_CLICK_DELAY). */
const AFTER_DOUBLE_CLICK = 260;

/**
 * Ce que le clic devait faire est fait : un minuteur de la page, posé après celui du double-clic du module, part
 * forcément après lui ; puis le repos de la page et une image (un centrage commencé a déjà bougé la caméra).
 * Seulement pour vérifier que rien ne se passe : le délai du module ne laisse aucun état à attendre.
 */
async function afterClick(page: Page): Promise<void> {
    await page.evaluate((ms) => new Promise((resolve) => setTimeout(resolve, ms)), AFTER_DOUBLE_CLICK);
    await settled(page);
    await nextFrames(page);
}

const SETTINGS = {
    trackerClickSelect: 'gm',
    trackerClickPan: true,
    trackerDoubleClickNoSelect: true,
    turnStartSelect: 'gm',
    turnStartPan: false,
};

test.describe('tracker : sélection du jeton', () => {
    let gm: Page;
    let player: Page;
    let table: Table;
    let errorsBefore: number;

    const set = (values: Partial<typeof SETTINGS>) =>
        gm.evaluate(
            async ({ moduleId, values: wanted }) => {
                for (const [key, value] of Object.entries(wanted)) {
                    await (game.settings as any).set(moduleId, key, value);
                }
            },
            { moduleId: MODULE_ID, values },
        );

    const controlled = (page: Page): Promise<string[]> =>
        page.evaluate(() => (globalThis as any).canvas.tokens.controlled.map((t: any) => t.id as string).sort());

    /**
     * Caméra à l'écart de tous les jetons, rien de sélectionné. D'abord le repos (début de tour, création des jetons) et
     * la fin d'un centrage animé en cours, qui ramènerait sinon la caméra après coup.
     */
    const reset = async (page: Page) => {
        await settled(gm, page);
        await page.evaluate(async () => {
            const canvas = (globalThis as any).canvas;
            await (globalThis as any).foundry.canvas.animation.CanvasAnimation.getAnimation('canvas.animatePan')?.promise;
            canvas.tokens.releaseAll();
            await canvas.pan({ x: 1800, y: 1800, scale: 1 });
        });
    };

    const pivot = (page: Page) =>
        page.evaluate(() => {
            const { x, y } = (globalThis as any).canvas.stage.pivot;
            return { x: Math.round(x), y: Math.round(y) };
        });

    const AWAY = () => ({ x: 1800, y: 1800 });

    const row = (page: Page, combatantId: string): Locator =>
        page.locator(`#combat li.combatant[data-combatant-id="${combatantId}"]`);

    /** Clic de la souris sur le nom porté par la ligne. */
    const clickRow = (page: Page, seat: Seat, line = 0) =>
        row(page, seat.combatantIds[line]).locator('.combatant-name').click();

    const expectSelected = async (page: Page, seat: Seat) => {
        await expect.poll(() => controlled(page)).toEqual([seat.tokenId]);
    };

    const expectNothing = async (page: Page) => {
        await afterClick(page);
        expect(await controlled(page)).toEqual([]);
    };

    const expectPanned = async (page: Page, seat: Seat) => {
        await expect.poll(() => pivot(page)).toEqual(seat.center);
    };

    const expectStill = async (page: Page) => {
        await afterClick(page);
        expect(await pivot(page)).toEqual(AWAY());
    };

    const closeSheets = async (page: Page) => {
        await page.evaluate(async () => {
            const g = globalThis as any;
            for (const app of [...g.foundry.applications.instances.values()]) {
                if (/Sheet/.test(app.constructor.name)) await app.close();
            }
        });
    };

    const sheets = (page: Page) =>
        page.evaluate(() =>
            [...(globalThis as any).foundry.applications.instances.values()]
                .filter((app: any) => /ActorSheet|AdversarySheet|CharacterSheet/.test(app.constructor.name))
                .map((app: any) => app.document.name as string),
        );

    test.beforeEach(async ({ gmSession, playerSession }) => {
        gm = gmSession.page;
        player = playerSession.page;
        errorsBefore = moduleErrors(gmSession).length + moduleErrors(playerSession).length;
        await set(SETTINGS);
        table = await seatCombat(gm, [player]);
        await reset(gm);
        await reset(player);
    });

    test.afterEach(async ({ gmSession, playerSession }) => {
        await closeSheets(gm);
        await closeSheets(player);
        await set(SETTINGS);
        expect(moduleErrors(gmSession).length + moduleErrors(playerSession).length).toBe(errorsBefore);
    });

    test('MJ : le clic sur chaque sorte de ligne sélectionne et centre', async () => {
        const { npc, hero, boss } = table;
        for (const [seat, line] of [
            [npc, 0],
            [hero, 0],
            [boss, 0],
            [boss, 1],
        ] as const) {
            await reset(gm);
            await clickRow(gm, seat, line);
            await expectSelected(gm, seat);
            await expectPanned(gm, seat);
        }
    });

    test('le clic remplace la sélection', async () => {
        await clickRow(gm, table.npc);
        await expectSelected(gm, table.npc);
        await clickRow(gm, table.hero);
        await expectSelected(gm, table.hero);
    });

    test('centrage au clic désactivé : sélection seule', async () => {
        await set({ trackerClickPan: false });
        await clickRow(gm, table.npc);
        await expectSelected(gm, table.npc);
        await expectStill(gm);
    });

    test('jeton absent de la scène affichée : rien', async () => {
        // Un combat lié à une scène quitte le tracker avec elle : il faut un combat sans scène.
        await gm.evaluate(async () => {
            await (game as any).combat.update({ scene: null });
            const other = await (globalThis as any).Scene.create({ name: 'Autre scène', width: 2000, height: 2000, padding: 0 });
            await other.view();
        });
        try {
            await gm.waitForFunction(() => (globalThis as any).canvas.scene?.name === 'Autre scène' && (globalThis as any).canvas.ready);
            await expect(row(gm, table.npc.combatantIds[0])).toBeVisible();
            const notes = await gm.locator('.notification').count();
            await clickRow(gm, table.npc);
            await afterClick(gm);
            expect(await controlled(gm)).toEqual([]);
            expect(await gm.locator('.notification').count()).toBeLessThanOrEqual(notes);
        } finally {
            await gm.evaluate(async () => {
                const g = game as any;
                await g.scenes.active.view();
                await g.scenes.getName('Autre scène')?.delete();
            });
            await gm.waitForFunction(() => (globalThis as any).canvas.ready);
        }
    });

    test('MJ : les contrôles de la ligne agissent sans sélectionner', async () => {
        const id = table.npc.combatantIds[0];
        const flag = (what: string) =>
            gm.evaluate(
                ({ combatantId, what: wanted, moduleId }) => {
                    const c = (game as any).combat.combatants.get(combatantId);
                    const group = (name: string) => c.getFlag(moduleId, name)?.[0]?.remaining ?? -1;
                    switch (wanted) {
                        case 'hidden':
                            return c.hidden;
                        case 'defeated':
                            return c.defeated;
                        case 'speed':
                            return c.getFlag('cosmere-rpg', 'turnSpeed') ?? 'slow';
                        case 'actions':
                            return group('actionsAvailableGroups');
                        case 'reactions':
                            return group('reactionsAvailable');
                        default:
                            return (game as any).combat.combatant?.id ?? null;
                    }
                },
                { combatantId: id, what, moduleId: MODULE_ID },
            );
        const press = async (selector: string, what: string) => {
            const before = await flag(what);
            await reset(gm);
            await row(gm, id).locator(selector).first().click();
            await expect.poll(() => flag(what), { message: selector }).not.toBe(before);
            await expectNothing(gm);
        };

        await press('button[data-action="toggleHidden"]', 'hidden');
        await press('button[data-action="toggleHidden"]', 'hidden');
        await press('button[data-action="toggleDefeated"]', 'defeated');
        await press('button[data-action="toggleDefeated"]', 'defeated');
        await press('button[data-action="useAction"]', 'actions');
        await press('button[data-action="restoreAction"]', 'actions');
        await press('button[data-action="useReaction"]', 'reactions');
        await press('button[data-action="restoreReaction"]', 'reactions');
        await press('[data-action="toggleSpeed"]', 'speed');
        await press('[data-action="toggleSpeed"]', 'speed');

        // Le ping (sans effet sur un document) et l'icône d'effet : ni sélection ni déplacement de caméra.
        for (const selector of ['button[data-action="pingCombatant"]', 'img.token-effect']) {
            await reset(gm);
            await row(gm, id).locator(selector).first().click();
            await expectNothing(gm);
            expect(await pivot(gm), selector).toEqual(AWAY());
        }

        // « Activate Turn » : le tour commence (et le début du tour sélectionne, réglage à part).
        await set({ turnStartSelect: 'off' });
        await press('.combatant-turn-finish-control', 'turn');
    });

    test('joueur : les contrôles de la ligne agissent sans sélectionner', async () => {
        await set({ trackerClickSelect: 'all' });
        const { hero } = table;
        const id = hero.combatantIds[0];

        await row(player, id).locator('button[data-action="panToCombatant"]').click();
        await expectPanned(player, hero);
        expect(await controlled(player)).toEqual([]);

        await reset(player);
        await row(player, id).locator('.combatant-turn-finish-control').click();
        await expect.poll(() => gm.evaluate(() => (game as any).combat.combatant?.id ?? null)).toBe(id);
        await expectNothing(player);
    });

    test('joueur, « tout le monde » : son PJ et le PNJ confié, sélection et centrage', async () => {
        await set({ trackerClickSelect: 'all' });
        for (const seat of [table.hero, table.ward]) {
            await reset(player);
            await clickRow(player, seat);
            await expectSelected(player, seat);
            await expectPanned(player, seat);
        }
    });

    test('joueur, jeton non possédé et visible : centrage seul', async () => {
        await set({ trackerClickSelect: 'all' });
        for (const seat of [table.npc, table.boss]) {
            await reset(player);
            await clickRow(player, seat);
            await expectPanned(player, seat);
            expect(await controlled(player)).toEqual([]);
        }
        await set({ trackerClickPan: false });
        await reset(player);
        await clickRow(player, table.npc);
        await expectNothing(player);
        await expectStill(player);
    });

    test('réglage du clic : désactivé, MJ seulement', async () => {
        await set({ trackerClickSelect: 'gm' });
        await clickRow(player, table.hero);
        await expectNothing(player);
        await expectStill(player);

        await set({ trackerClickSelect: 'off' });
        for (const [page, seat] of [
            [gm, table.npc],
            [player, table.hero],
        ] as const) {
            await clickRow(page, seat);
            await expectNothing(page);
            await expectStill(page);
        }
    });

    test('double-clic, réglage « oui » : la fiche, sans sélection', async () => {
        await row(gm, table.npc.combatantIds[0]).locator('.combatant-name').dblclick();
        await expect.poll(() => sheets(gm)).toContain(table.npc.name);
        await expectNothing(gm);
        await expectStill(gm);
    });

    test('double-clic, réglage « non » : sélection immédiate et fiche', async () => {
        await set({ trackerDoubleClickNoSelect: false });
        await row(gm, table.npc.combatantIds[0]).locator('.combatant-name').dblclick();
        await expectSelected(gm, table.npc);
        await expect.poll(() => sheets(gm)).toContain(table.npc.name);
    });

    /** « Activate Turn » à la souris, depuis la page de celui qui a le droit. */
    const activate = async (page: Page, seat: Seat, line = 0) => {
        const id = seat.combatantIds[line];
        await row(page, id).locator('.combatant-turn-finish-control').click();
        await expect.poll(() => gm.evaluate(() => (game as any).combat.combatant?.id ?? null)).toBe(id);
    };

    // La souris reste où le clic précédent l'a laissée : le tracker redessiné peut y remettre ce bouton.
    test('« Activate Turn » déjà sous la souris : le clic passe', async () => {
        await set({ turnStartSelect: 'off' });
        await row(gm, table.npc.combatantIds[0]).locator('.combatant-turn-finish-control').hover();
        await activate(gm, table.npc);
    });

    test('début du tour d’un PNJ géré par le MJ : sélection côté MJ seulement', async () => {
        await set({ turnStartSelect: 'all' });
        await activate(gm, table.npc);
        await expectSelected(gm, table.npc);
        await expectNothing(player);
        await expectStill(gm);

        // « Terminer le tour » (le « Tour suivant » du système) ne commence le tour de personne.
        await reset(gm);
        await gm.evaluate(() => (game as any).combat.nextTurn());
        await expect.poll(() => gm.evaluate(() => (game as any).combat.turn)).toBeNull();
        await expectNothing(gm);

        // Une macro qui passe au tour d'un combattant : même sélection.
        await gm.evaluate(async (id) => {
            const combat = (game as any).combat;
            await combat.update({ turn: combat.turns.findIndex((c: any) => c.id === id) });
        }, table.npc.combatantIds[0]);
        await expectSelected(gm, table.npc);
    });

    test('début du tour d’un boss : sélection de son jeton', async () => {
        await activate(gm, table.boss, 1);
        await expectSelected(gm, table.boss);
        await reset(gm);
        await activate(gm, table.boss, 0);
        await expectSelected(gm, table.boss);
    });

    test('début du tour d’un PJ ou d’un PNJ confié : rien côté MJ, le joueur si « tout le monde »', async () => {
        for (const seat of [table.hero, table.ward]) {
            await activate(gm, seat);
            await expectNothing(gm);
            await expectNothing(player);
        }
        await set({ turnStartSelect: 'all' });
        await gm.evaluate(async () => {
            const combat = (game as any).combat;
            await combat.update({ turn: null });
        });
        for (const seat of [table.hero, table.ward]) {
            await reset(player);
            await activate(player, seat);
            await expectSelected(player, seat);
            await expectNothing(gm);
            await expectStill(player);
        }
    });

    test('début du tour désactivé : rien', async () => {
        await set({ turnStartSelect: 'off' });
        await activate(gm, table.npc);
        await expectNothing(gm);
    });

    test('centrage au début du tour', async () => {
        await set({ turnStartSelect: 'all', turnStartPan: true });
        await activate(gm, table.npc);
        await expectSelected(gm, table.npc);
        await expectPanned(gm, table.npc);
        // Le joueur ne possède pas ce PNJ : sa caméra ne bouge pas.
        await expectStill(player);

        await activate(gm, table.hero);
        await expectSelected(player, table.hero);
        await expectPanned(player, table.hero);
    });
});
