// Un état agit de même, posé sur le personnage ou rangé dans un de ses objets (#58). Vraie souris pour l'effet
// d'objet, depuis l'onglet des effets de la fiche, en MJ et en joueur.
import type { Page } from '@playwright/test';
import { CHARACTER, FIXTURES_ID, MARK, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, type Session, settled } from './foundry';
import { closeWindows, newFight, state, type Fight } from './play';
import { seatCombat } from './tracker';

const ITEM = 'Banc blessure';
/**
 * Au-delà, un arrêt n'est plus pris pour celui de la fin du tour : la fenêtre de 3 s du module (TURN_END_WINDOW,
 * src/module/reaction-conditions.ts), mesurée par Date.now() chez le MJ. L'essai avance l'horloge du MJ d'autant.
 */
const AFTER_TURN_END = 3500;

/** Retire les objets du banc et les états posés. */
async function clear(gm: Page): Promise<void> {
    await gm.evaluate(
        async ({ item }) => {
            for (const actor of (game as any).actors) {
                const items = actor.items.filter((i: any) => i.name === item).map((i: any) => i.id);
                if (items.length) await actor.deleteEmbeddedDocuments('Item', items);
                for (const status of [...actor.statuses]) await actor.toggleStatusEffect(status, { active: false });
            }
        },
        { item: ITEM },
    );
}

/** Ajoute au combattant un objet qui porte l'état. Rend l'uuid de l'effet. */
const giveItem = (gm: Page, combatantId: string, status = 'surprised', extra: Record<string, unknown> = {}) =>
    gm.evaluate(
        async ({ id, status, extra, name, mark }) => {
            const actor = (game as any).combat.combatants.get(id).actor;
            const [item] = await actor.createEmbeddedDocuments('Item', [
                {
                    name,
                    type: 'injury',
                    flags: mark,
                    effects: [{ name, img: 'icons/svg/blood.svg', statuses: [status], transfer: true, ...extra }],
                },
            ]);
            return item.effects.contents[0].uuid as string;
        },
        { id: combatantId, status, extra, name: ITEM, mark: MARK },
    );

const removeItem = (gm: Page, combatantId: string) =>
    gm.evaluate(
        async ({ id, name }) => {
            const actor = (game as any).combat.combatants.get(id).actor;
            await actor.items.getName(name).delete();
        },
        { id: combatantId, name: ITEM },
    );

const setStatus = (gm: Page, combatantId: string, status: string, active: boolean) =>
    gm.evaluate(
        async ({ id, status, active }) => {
            await (game as any).combat.combatants.get(id).actor.toggleStatusEffect(status, { active });
        },
        { id: combatantId, status, active },
    );

const setDirectDisabled = (gm: Page, combatantId: string, disabled: boolean) =>
    gm.evaluate(
        async ({ id, disabled }) => {
            const actor = (game as any).combat.combatants.get(id).actor;
            await actor.effects.find((e: any) => e.statuses.has('surprised')).update({ disabled });
        },
        { id: combatantId, disabled },
    );

/** La fiche du combattant, ouverte sur l'onglet des effets ; rend la ligne de l'effet. */
async function effectRow(page: Page, fight: Fight, uuid: string) {
    const sheetId = await page.evaluate(async (id) => {
        const actor = (game as any).combat.combatants.get(id).actor;
        await actor.sheet.render(true);
        return actor.sheet.id as string;
    }, fight.combatantId);
    const sheet = page.locator(`[id="${sheetId}"]`);
    await sheet.locator('nav [data-tab="effects"]').first().click();
    return sheet.locator(`li.effect[data-uuid="${uuid}"]`);
}

async function clickToggle(page: Page, fight: Fight, uuid: string): Promise<void> {
    const row = await effectRow(page, fight, uuid);
    await row.locator('[data-action="toggle-effect-active"]').click();
}

async function clickRemove(page: Page, fight: Fight, uuid: string): Promise<void> {
    const row = await effectRow(page, fight, uuid);
    await row.locator('[data-action="toggle-effect-controls"]').click();
    const label = await page.evaluate(() => (game as any).i18n.localize('GENERIC.Button.Remove') as string);
    // Le menu contextuel est celui du système : des boutons dans la fiche.
    await page.getByRole('button', { name: label }).click();
}

/** Personne n'a le tour : hors de son tour, passé le délai de la fin de tour. */
async function leaveTurn(gm: Page): Promise<void> {
    await gm.evaluate(async () => {
        await (game as any).combat.nextTurn();
    });
    await settled(gm);
    await gm.evaluate(({ id, ms }) => (globalThis as any).game.modules.get(id).api.advanceClock(ms), { id: FIXTURES_ID, ms: AFTER_TURN_END });
}

const reactions = async (page: Page, fight: Fight) => (await state(page, fight))?.reactions;

for (const role of ['MJ', 'joueur'] as const) {
    test.describe(`état porté par un objet, en ${role}`, () => {
        let gm: Page;
        let page: Page;
        let session: Session;
        let errorsBefore: number;

        test.beforeEach(async ({ gmSession, playerSession }) => {
            gm = gmSession.page;
            session = role === 'MJ' ? gmSession : playerSession;
            page = session.page;
            errorsBefore = moduleErrors(session).length + moduleErrors(gmSession).length;
            await clear(gm);
        });

        test.afterEach(async ({ gmSession }) => {
            await closeWindows(page);
            await clear(gmSession.page);
            expect(moduleErrors(session).length + moduleErrors(gmSession).length).toBe(errorsBefore);
        });

        for (const moment of ['pendant son tour', 'hors de son tour']) {
            test(`créer, désactiver, activer, supprimer, ${moment}`, async () => {
                const fight = await newFight(gm, CHARACTER);
                if (moment === 'hors de son tour') await leaveTurn(gm);
                const uuid = await giveItem(gm, fight.combatantId);
                await expect.poll(() => reactions(page, fight)).toBe(0);
                await clickToggle(page, fight, uuid);
                await expect.poll(() => reactions(page, fight)).toBe(1);
                await clickToggle(page, fight, uuid);
                await expect.poll(() => reactions(page, fight)).toBe(0);
                await clickRemove(page, fight, uuid);
                await expect.poll(() => reactions(page, fight)).toBe(1);
                expect((await state(page, fight))!.actions).toBe(3);
            });
        }

        test('l’objet ajouté puis retiré, au tour suivant : action et réaction prises', async () => {
            const fight = await newFight(gm, CHARACTER);
            await leaveTurn(gm);
            await giveItem(gm, fight.combatantId);
            await expect.poll(() => reactions(page, fight)).toBe(0);
            await gm.evaluate(async (id) => {
                const combat = (game as any).combat;
                await combat.setCurrentTurnFromCombatant(combat.combatants.get(id));
            }, fight.combatantId);
            await expect.poll(() => state(page, fight)).toMatchObject({ actions: 2, reactions: 0 });
            // Le retrait d'office ne touche pas l'effet d'un objet.
            await leaveTurn(gm);
            expect(await gm.evaluate((name) => (game as any).actors.getName(name).statuses.has('surprised'), CHARACTER)).toBe(true);
            await removeItem(gm, fight.combatantId);
            await expect.poll(() => reactions(page, fight)).toBe(1);
        });

        test('deux sources : la réaction n’est rendue qu’à la dernière', async () => {
            const fight = await newFight(gm, CHARACTER);
            const uuid = await giveItem(gm, fight.combatantId, 'disoriented');
            await setStatus(gm, fight.combatantId, 'surprised', true);
            await expect.poll(() => reactions(page, fight)).toBe(0);
            await setStatus(gm, fight.combatantId, 'surprised', false);
            await settled(gm, page);
            expect(await reactions(page, fight)).toBe(0);
            await clickToggle(page, fight, uuid);
            await expect.poll(() => reactions(page, fight)).toBe(1);
        });

        test('effet non transféré ou créé désactivé : rien', async () => {
            const fight = await newFight(gm, CHARACTER);
            await giveItem(gm, fight.combatantId, 'surprised', { transfer: false });
            await removeItem(gm, fight.combatantId);
            await giveItem(gm, fight.combatantId, 'stunned', { disabled: true });
            await settled(gm, page);
            expect(await state(gm, fight)).toMatchObject({ actions: 3, reactions: 1 });
        });
    });
}

test.describe('état et source, cas du MJ', () => {
    let gm: Page;
    let errorsBefore: number;

    test.beforeEach(async ({ gmSession }) => {
        gm = gmSession.page;
        errorsBefore = moduleErrors(gmSession).length;
        await clear(gm);
    });

    test.afterEach(async ({ gmSession }) => {
        await gm.evaluate((id) => (game.settings as any).set(id, 'conditionsApplyToActions', true), MODULE_ID);
        await clear(gmSession.page);
        expect(moduleErrors(gmSession).length).toBe(errorsBefore);
    });

    test('effet direct : désactiver rend la réaction, activer la reprend', async () => {
        const fight = await newFight(gm, CHARACTER);
        await leaveTurn(gm);
        await setStatus(gm, fight.combatantId, 'surprised', true);
        await expect.poll(() => reactions(gm, fight)).toBe(0);
        await setDirectDisabled(gm, fight.combatantId, true);
        await expect.poll(() => reactions(gm, fight)).toBe(1);
        await setDirectDisabled(gm, fight.combatantId, false);
        await expect.poll(() => reactions(gm, fight)).toBe(0);
    });

    test('réglage désactivé : rien', async () => {
        await gm.evaluate((id) => (game.settings as any).set(id, 'conditionsApplyToActions', false), MODULE_ID);
        const fight = await newFight(gm, CHARACTER);
        await giveItem(gm, fight.combatantId);
        await settled(gm);
        expect(await reactions(gm, fight)).toBe(1);
    });

    test('activation sur combatStart', async () => {
        const fight = await newFight(gm, CHARACTER);
        const uuid = await giveItem(gm, fight.combatantId, 'surprised', { disabled: true });
        await gm.evaluate(
            async (effect) => {
                const g = game as any;
                const combat = g.combat;
                await combat.update({ round: 0, turn: null });
                (globalThis as any).Hooks.once('combatStart', () => {
                    void (globalThis as any).fromUuidSync(effect).update({ disabled: false });
                });
                await combat.startCombat();
            },
            uuid,
        );
        await expect.poll(() => reactions(gm, fight)).toBe(0);
    });

    test('acteur sans jeton sur la scène', async () => {
        const combatantId = await gm.evaluate(async (name) => {
            const g = game as any;
            for (const combat of [...g.combats]) await combat.delete();
            const scene = g.scenes.active;
            await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));
            const combat = await (globalThis as any).Combat.create({ active: true });
            const [combatant] = await combat.createEmbeddedDocuments('Combatant', [{ actorId: g.actors.getName(name).id }]);
            await combat.startCombat();
            return combatant.id as string;
        }, CHARACTER);
        const fight = { combatantId, actorId: '' };
        await expect.poll(() => reactions(gm, fight)).toBe(1);
        await setStatus(gm, combatantId, 'surprised', true);
        await expect.poll(() => reactions(gm, fight)).toBe(0);
        await setStatus(gm, combatantId, 'surprised', false);
        await expect.poll(() => reactions(gm, fight)).toBe(1);
    });

    for (const source of ['direct', 'objet']) {
        test(`boss : un autre module désactive Surprised (${source}) à la fin du premier tour`, async () => {
            const table = await seatCombat(gm, []);
            const [first, second] = table.boss.combatantIds;
            if (source === 'direct') await setStatus(gm, first, 'surprised', true);
            else await giveItem(gm, first);
            await gm.evaluate(
                (id) => {
                    const hooks = (globalThis as any).Hooks;
                    const hook = hooks.on('combatTurnChange', (combat: any, prior: any) => {
                        if (prior?.combatantId !== id) return;
                        hooks.off('combatTurnChange', hook);
                        for (const effect of combat.combatants.get(id).actor.allApplicableEffects()) {
                            if (effect.statuses.has('surprised')) void effect.update({ disabled: true });
                        }
                    });
                },
                first,
            );
            const activate = (id: string) =>
                gm.evaluate(async (id) => {
                    const combat = (game as any).combat;
                    await combat.setCurrentTurnFromCombatant(combat.combatants.get(id));
                }, id);
            const look = async () =>
                gm.evaluate(
                    ({ id, moduleId }) => {
                        const c = (game as any).combat.combatants.get(id);
                        return {
                            missing:
                                (c.turnSpeed === 'fast' ? 2 : 3) - c.getFlag(moduleId, 'actionsAvailableGroups')[0].remaining,
                            reactions: c.getFlag(moduleId, 'reactionsAvailable')[0].remaining as number,
                        };
                    },
                    { id: (await current()) as string, moduleId: MODULE_ID },
                );
            const current = () => gm.evaluate(() => ((game as any).combat.combatant?.id ?? null) as string | null);

            await activate(first);
            await expect.poll(look).toEqual({ missing: 1, reactions: 0 });
            await activate(second);
            await expect.poll(current).toBe(second);
            await settled(gm);
            expect(await look()).toEqual({ missing: 0, reactions: 1 });
        });
    }
});
