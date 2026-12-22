// Reprendre conscience avec Cosmere Advanced Cards actif : sa carte « retirer Unconscious » ne doit pas doubler le
// bouton de ce module. Joué par `npm run test:e2e:cards` seulement (le module est absent de l'instance ordinaire).
import type { Page } from '@playwright/test';
import { CHARACTER } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, settled } from './foundry';
import { seatCombat, type Seat, type Table } from './tracker';

const CARDS = 'cosmere-advanced-cards';

test.describe('reprendre conscience avec Cosmere Advanced Cards', () => {
    test.skip(!process.env.E2E_CARDS, 'instance sans Cosmere Advanced Cards (npm run test:e2e:cards)');

    let gm: Page;
    let player: Page;
    let table: Table;
    let errorsBefore: number;

    const row = (page: Page, seat: Seat) =>
        page.locator(`#combat li.combatant[data-combatant-id="${seat.combatantIds[0]}"]`);
    const current = () => gm.evaluate(() => ((game as any).combat.combatant?.id ?? null) as string | null);

    const prepare = (health: number) =>
        gm.evaluate(
            async ({ name, health }) => {
                const actor = (game as any).actors.getName(name);
                await actor.update({ 'system.resources.hea.value': health });
                await actor.toggleStatusEffect('prone', { active: true });
                await actor.toggleStatusEffect('unconscious', { active: true });
                // Les cartes de la chute à 0 ne comptent pas
                await (game as any).messages.documentClass.deleteDocuments([], { deleteAll: true });
            },
            { name: CHARACTER, health },
        );

    /** Les cartes « retirer Unconscious » de Cosmere Advanced Cards, et les messages de reprise de ce module. */
    const counts = () =>
        gm.evaluate((cards) => {
            const messages = [...(game as any).messages];
            return {
                card: messages.filter((m: any) => m.flags?.[cards]?.recovery).length,
                wakeUp: messages.filter((m: any) => m.content.includes('cae-wake-up')).length,
            };
        }, CARDS);

    const look = () =>
        gm.evaluate((name) => {
            const actor = (game as any).actors.getName(name);
            return {
                unconscious: actor.statuses.has('unconscious') as boolean,
                prone: actor.statuses.has('prone') as boolean,
                health: actor.system.resources.hea.value as number,
            };
        }, CHARACTER);

    /** Le personnage joue son tour et le finit, à la souris. */
    const playTurn = async () => {
        await row(player, table.hero).locator('[data-action="activateCombatant"]').click();
        await expect.poll(current).toBe(table.hero.combatantIds[0]);
        // Le début de tour, chez le MJ.
        await settled(gm);
        await player.locator('#combat button[data-action="nextTurn"]').click();
        await expect.poll(current).toBeNull();
    };

    test.beforeEach(async ({ gmSession, playerSession }) => {
        gm = gmSession.page;
        player = playerSession.page;
        await gm.evaluate(async (name) => {
            const actor = (game as any).actors.getName(name);
            for (const status of [...actor.statuses]) await actor.toggleStatusEffect(status, { active: false });
        }, CHARACTER);
        errorsBefore = moduleErrors(gmSession).length + moduleErrors(playerSession).length;
        table = await seatCombat(gm, [player]);
        // Sans Cosmere Advanced Cards, ces essais ne diraient rien
        expect(await gm.evaluate((id) => (game as any).modules.get(id)?.active as boolean, CARDS)).toBe(true);
    });

    test.afterEach(async ({ gmSession, playerSession }) => {
        await gm.evaluate(async (name) => {
            const actor = (game as any).actors.getName(name);
            for (const status of [...actor.statuses]) await actor.toggleStatusEffect(status, { active: false });
        }, CHARACTER);
        expect(moduleErrors(gmSession).length + moduleErrors(playerSession).length).toBe(errorsBefore);
    });

    test('témoin : la santé qui remonte, Unconscious encore là, fait paraître la carte du module', async () => {
        await prepare(0);
        await gm.evaluate((name) => (game as any).actors.getName(name).update({ 'system.resources.hea.value': 3 }), CHARACTER);
        await expect.poll(counts).toEqual({ card: 1, wakeUp: 0 });
    });

    test('santé à 0 : le bouton remet à 1 et réveille, sans la carte du module', async () => {
        await prepare(0);
        await playTurn();
        await player.locator('#sidebar-tabs [data-tab="chat"]').click();
        await expect(player.locator('#chat .cae-wake-up')).toHaveCount(1);
        await player.locator('#chat .cae-wake-up').click();
        await expect.poll(look).toEqual({ unconscious: false, prone: true, health: 1 });
        // La carte, si elle venait, serait venue
        await settled(gm, player);
        expect(await counts()).toEqual({ card: 0, wakeUp: 1 });
    });

    test('santé au-dessus de 0 : pas de message de ce module, la carte de Cosmere Advanced Cards suffit', async () => {
        await prepare(4);
        await playTurn();
        await settled(gm, player);
        expect((await counts()).wakeUp).toBe(0);
    });
});
