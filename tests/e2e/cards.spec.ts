// Reprendre conscience avec Cosmere Advanced Cards actif : la carte est à lui, ce module n'écrit rien. Avec ses
// versions faites pour le socle seulement (`CARDS`) : la 0.5.8 et les plus anciennes sont en conflit
// avec lui. Joué par `npm run test:e2e:cards` seulement (le module est absent de l'instance ordinaire).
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

    /** Les cartes de Cosmere Advanced Cards : santé revenue au-dessus de 0, rappel de fin de tour ; et tous les messages. */
    const counts = () =>
        gm.evaluate((cards) => {
            const messages = [...(game as any).messages];
            const flags = messages.map((m: any) => m.flags?.[cards] ?? {});
            return {
                recover: flags.filter((f: any) => f.ruleCard?.request?.rule === 'health.recover').length,
                reminder: flags.filter((f: any) => f.regainConsciousness).length,
                all: messages.length,
            };
        }, CARDS);

    const states = () => gm.evaluate((name) => [...(game as any).actors.getName(name).statuses].sort() as string[], CHARACTER);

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
        await expect.poll(counts).toEqual({ recover: 1, reminder: 0, all: 1 });
    });

    test('fin du tour : le rappel de Cosmere Advanced Cards, seul message ; son bouton réveille', async () => {
        await prepare(0);
        await playTurn();
        await expect.poll(counts).toEqual({ recover: 0, reminder: 1, all: 1 });
        await settled(gm, player);
        expect(await counts()).toEqual({ recover: 0, reminder: 1, all: 1 });
        await player.locator('#sidebar-tabs [data-tab="chat"]').click();
        await player.locator('#chat .cac-regain').click();
        await expect.poll(states).toEqual(['prone']);
    });
});
