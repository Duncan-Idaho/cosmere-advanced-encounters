// Le combat des essais du tracker : un PJ, un PNJ géré par le MJ, un PNJ confié au joueur et un boss.
import { expect, type Page } from '@playwright/test';
import { CHARACTER, MARK, PLAYER } from './constants';

export interface Seat {
    name: string;
    tokenId: string;
    /** Une ligne du tracker par combattant : deux pour un boss. */
    combatantIds: string[];
    center: { x: number; y: number };
}

export interface Table {
    hero: Seat;
    npc: Seat;
    ward: Seat;
    boss: Seat;
}

const NAMES = { hero: CHARACTER, npc: 'Banc PNJ du MJ', ward: 'Banc PNJ confié', boss: 'Banc boss' };

/** Combat neuf, commencé, sans tour en cours ; l'onglet Combat ouvert sur chaque poste. */
export async function seatCombat(gm: Page, players: Page[]): Promise<Table> {
    const table: Table = await gm.evaluate(
        async ({ names, playerName, mark }) => {
            const g = game as any;
            const win = globalThis as any;
            for (const combat of [...g.combats]) await combat.delete();
            const scene = g.scenes.active;
            if (win.canvas.scene?.id !== scene.id) await scene.view();
            await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));

            const player = g.users.getName(playerName);
            const OWNER = win.CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
            const adversary = async (name: string, extra: any = {}) =>
                g.actors.getName(name) ??
                win.Actor.create({ name, type: 'adversary', ...extra, flags: mark });
            await adversary(names.npc);
            await adversary(names.ward, { ownership: { default: 0, [player.id]: OWNER } });
            await adversary(names.boss, { system: { role: 'boss' } });

            const seats: any = {};
            const positions: any = { hero: [300, 300], npc: [700, 300], ward: [300, 700], boss: [700, 700] };
            for (const [key, name] of Object.entries(names)) {
                const [x, y] = positions[key];
                const actor = g.actors.getName(name);
                const prototype = await actor.getTokenDocument(
                    { x, y, ...(key === 'hero' ? { actorLink: true } : {}) },
                    { parent: scene },
                );
                const [token] = await scene.createEmbeddedDocuments('Token', [
                    { ...prototype.toObject(), flags: { ...prototype.flags, ...mark } },
                ]);
                seats[key] = {
                    name,
                    tokenId: token.id,
                    center: {
                        x: x + (token.width * scene.grid.size) / 2,
                        y: y + (token.height * scene.grid.size) / 2,
                    },
                };
            }
            // Un effet visible sur la ligne du PNJ du MJ : son icône est l'un des contrôles.
            const npcToken = scene.tokens.get(seats.npc.tokenId);
            await npcToken.actor.createEmbeddedDocuments('ActiveEffect', [
                { name: 'Banc effet', img: 'icons/svg/aura.svg', duration: { rounds: 99 } },
            ]);

            const combat = await win.Combat.create({ scene: scene.id, active: true });
            await combat.createEmbeddedDocuments(
                'Combatant',
                Object.values(seats).map((seat: any) => ({
                    tokenId: seat.tokenId,
                    sceneId: scene.id,
                    actorId: scene.tokens.get(seat.tokenId).actorId,
                })),
            );
            await combat.startCombat();
            return seats;
        },
        { names: NAMES, playerName: PLAYER, mark: MARK },
    );

    // Le boss reçoit sa seconde ligne du module, chez le MJ, après coup.
    await expect.poll(() => gm.evaluate(() => (game as any).combat.combatants.size)).toBe(5);
    const lines: Record<string, string[]> = await gm.evaluate(() => {
        const out: Record<string, string[]> = {};
        for (const c of (game as any).combat.turns) (out[c.tokenId] ??= []).push(c.id);
        return out;
    });
    for (const seat of Object.values(table)) seat.combatantIds = lines[seat.tokenId];

    for (const page of [gm, ...players]) await openTracker(page);
    return table;
}

/** Ouvre l'onglet Combat à la souris et attend les cinq lignes et les jetons à l'écran. */
export async function openTracker(page: Page): Promise<void> {
    await page.waitForFunction(() => {
        const canvas = (globalThis as any).canvas;
        return canvas.ready && canvas.tokens.placeables.length === 4;
    });
    if (!(await page.locator('#combat li.combatant').first().isVisible())) {
        await page.locator('#sidebar [data-tab="combat"]').first().click();
    }
    await expect(page.locator('#combat li.combatant')).toHaveCount(5);
    await expect(page.locator('#combat li.combatant').first()).toBeVisible();
}
