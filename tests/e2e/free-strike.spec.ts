// La réaction d'attaque d'opportunité puis la frappe, depuis la fiche, à la souris, en MJ puis en joueur, hors du tour
// du personnage : la frappe est payée par la réaction. Actions désignées par l'empreinte de leur identifiant.
import type { Page } from '@playwright/test';
import { actionKey } from './keys';
import { refill, systemAction } from './actions';
import { CHARACTER, CONTENT_MODULES, MARK, MODULE_ID, PLAYER } from './constants';
import { findContent, importContent } from './content';
import { expect, test } from './fixtures';
import { moduleErrors, type Session } from './foundry';
import { answerDialogs, closeWindows, type Fight, newFight, state, useFromSheet } from './play';

// Identifiants assemblés : aucun en clair.
const REACTION = actionKey(['reactive', 'strike'].join('_'));
const UNARMED_HANDBOOK = actionKey('unarmed');
const UNARMED = actionKey(['unarmed', 'attack'].join('-'));

const setting = (gm: Page, value: string) =>
    gm.evaluate(({ moduleId, v }) => (game.settings as any).set(moduleId, 'checkActionUsability', v), { moduleId: MODULE_ID, v: value });

/** Une arme du système de ce type d'attaque, équipée ; rend l'identifiant de sa frappe. */
const weaponStrike = (gm: Page, attack: 'melee' | 'ranged') =>
    gm.evaluate(
        async ({ name, mark, attack }) => {
            const actor = (game as any).actors.getName(name);
            const weapons = await (game as any).packs.get('cosmere-rpg.items').getDocuments({ type: 'weapon' });
            const source = weapons
                .filter((w: any) => w.system.attack.type === attack && !w.system.traits?.loaded?.defaultActive)
                .sort((a: any, b: any) => a.id.localeCompare(b.id))[0]
                .toObject();
            source.system.equipped = true;
            source.flags = { ...source.flags, ...mark };
            const [weapon] = await actor.createEmbeddedDocuments('Item', [source]);
            return weapon.strikeAction.id as string;
        },
        { name: CHARACTER, mark: MARK, attack },
    );

/** Le tour n'est à personne : le personnage agit hors de son tour, avec ces actions restantes. */
async function offTurn(gm: Page, fight: Fight, actions: number): Promise<void> {
    await gm.evaluate(
        async ({ id, moduleId, actions }) => {
            const combat = (game as any).combat;
            await combat.update({ turn: null });
            await combat.combatants
                .get(id)
                .setFlag(moduleId, 'actionsAvailableGroups', [{ max: 3, remaining: actions, used: 3 - actions, name: 'base' }]);
        },
        { id: fight.combatantId, moduleId: MODULE_ID, actions },
    );
    await expect.poll(async () => (await state(gm, fight))!.actions).toBe(actions);
}

const record = (page: Page, fight: Fight) =>
    page.evaluate(
        ({ id, moduleId }) => {
            const flags = (game as any).combat.combatants.get(id).flags[moduleId];
            const groups: any[] = flags.actionsAvailableGroups;
            return {
                base: groups[0].remaining as number,
                reserved: groups.slice(1).map((g) => g.remaining as number),
                rea: flags.reactionsAvailable[0].remaining as number,
                taken: (flags.actionsUsed ?? []).length as number,
            };
        },
        { id: fight.combatantId, moduleId: MODULE_ID },
    );

/** Utilise depuis la fiche, répond aux dialogues et attend cet état. */
async function play(page: Page, gm: Page, fight: Fight, itemId: string, expected: Awaited<ReturnType<typeof record>>) {
    await useFromSheet(page, fight, itemId);
    await answerDialogs(page, async () => JSON.stringify(await record(page, fight)) === JSON.stringify(expected));
    await expect.poll(() => record(gm, fight)).toEqual(expected);
    await closeWindows(page);
}

/** En-têtes des attaques cherchées, à la forme des blocs de statistiques. */
type Attack = 'meleeStrike' | 'rangedStrike' | 'meleeOther';

/**
 * Importe le premier adversaire (non boss) du contenu qui porte une attaque d'une action de chacune de ces formes, et
 * le confie au joueur ; rend son nom et les identifiants des actions.
 */
const adversary = (gm: Page, wanted: Attack[]) =>
    gm.evaluate(
        async ({ wanted, modules, mark, player }) => {
            const g = game as any;
            const formOf = (action: any): string | undefined => {
                const text = (action.system.description?.value ?? '').replace(/<[^>]*>|&nbsp;/g, ' ').trim();
                const header = /^Attack\b(.*?)Targets/s.exec(text)?.[1];
                if (header === undefined || action.system.activation.cost.value !== 1) return undefined;
                const strike = action.system.id.startsWith('strike-');
                if (/reach/i.test(header)) return strike ? 'meleeStrike' : 'meleeOther';
                return strike && /range/i.test(header) ? 'rangedStrike' : undefined;
            };
            const packs = [...g.packs]
                .filter((p: any) => p.documentName === 'Actor' && modules.includes(p.metadata.packageName))
                .sort((a: any, b: any) => a.collection.localeCompare(b.collection));
            for (const pack of packs as any[]) {
                for (const source of (await pack.getDocuments()).sort((a: any, b: any) => a.id.localeCompare(b.id))) {
                    if (source.type !== 'adversary' || source.system.role === 'boss') continue;
                    if (!wanted.every((w) => source.items.some((i: any) => i.type === 'action' && formOf(i) === w))) continue;
                    const actor = await g.actors.importFromCompendium(pack, source.id, { flags: { ...source.flags, ...mark } });
                    // Foundry 14 remplace à l’import les droits passés ici par ceux de l’importateur : posés ensuite.
                    await actor.update({ ownership: { [g.users.getName(player).id]: 3 } });
                    return {
                        name: actor.name as string,
                        ids: wanted.map((w) => actor.items.find((i: any) => i.type === 'action' && formOf(i) === w).id as string),
                    };
                }
            }
            throw new Error(`aucun adversaire avec ${wanted.join(', ')}`);
        },
        { wanted, modules: CONTENT_MODULES, mark: MARK, player: PLAYER },
    );

const warnings = (page: Page) => page.locator('.notification.warning').count();

interface Case {
    label: string;
    setting: 'warn' | 'block';
    actions: number;
    strike: 'weapon' | 'unarmed';
    /** Réaction et frappe à mains nues du Stormlight Handbook. */
    handbook?: boolean;
}

const CASES: Case[] = [
    { label: 'arme, 3 actions, warn', setting: 'warn', actions: 3, strike: 'weapon' },
    { label: 'arme, 0 action, warn', setting: 'warn', actions: 0, strike: 'weapon' },
    { label: 'arme, 0 action, block', setting: 'block', actions: 0, strike: 'weapon' },
    { label: 'mains nues, 0 action, block', setting: 'block', actions: 0, strike: 'unarmed' },
    { label: 'manuels : mains nues, 0 action, block', setting: 'block', actions: 0, strike: 'unarmed', handbook: true },
];

test.describe('frappe payée par la réaction', () => {
    const scenario = async (session: Session, gm: Page, checkSetting: string, run: () => Promise<void>) => {
        const itemsBefore: string[] = await gm.evaluate((name) => (game as any).actors.getName(name).items.map((i: any) => i.id), CHARACTER);
        const errorsBefore = moduleErrors(session).length;
        try {
            await refill(gm);
            await gm.evaluate((name) => (game as any).actors.getName(name).toggleStatusEffect('surprised', { active: false }), CHARACTER);
            await setting(gm, checkSetting);
            await run();
            expect(moduleErrors(session).length).toBe(errorsBefore);
        } finally {
            await closeWindows(session.page);
            await setting(gm, 'warn');
            await gm.evaluate(
                async ({ name, ids }) => {
                    const actor = (game as any).actors.getName(name);
                    const added = actor.items.filter((i: any) => !ids.includes(i.id) && !i.isEphemeral).map((i: any) => i.id);
                    await actor.deleteEmbeddedDocuments('Item', added);
                },
                { name: CHARACTER, ids: itemsBefore },
            );
        }
    };

    /** L'action de cette empreinte : celle du système, ou celle du Stormlight Handbook. */
    const action = async (gm: Page, key: string, handbook?: boolean) => {
        if (!handbook) return systemAction(gm, key);
        const found = await findContent(gm, key, 'Item', /^cosmere-rpg-stormlight-handbook\./);
        return (await importContent(gm, found, key)).actionId;
    };

    for (const role of ['MJ', 'joueur'] as const) {
        for (const c of CASES) {
            test(`${c.label}, en ${role}`, async ({ gmSession, playerSession }) => {
                const gm = gmSession.page;
                const session: Session = role === 'MJ' ? gmSession : playerSession;
                const page = session.page;
                await scenario(session, gm, c.setting, async () => {
                    const reaction = await action(gm, REACTION, c.handbook);
                    const unarmed = c.handbook ? UNARMED_HANDBOOK : UNARMED;
                    const strike = c.strike === 'weapon' ? await weaponStrike(gm, 'melee') : await action(gm, unarmed, c.handbook);
                    const fight = await newFight(gm, CHARACTER);
                    await offTurn(gm, fight, c.actions);
                    await expect.poll(() => record(page, fight)).toMatchObject({ base: c.actions });
                    const a = c.actions;
                    await play(page, gm, fight, reaction, { base: a, reserved: [1], rea: 0, taken: 0 });
                    const warned = await warnings(page);
                    await play(page, gm, fight, strike, { base: a, reserved: [0], rea: 0, taken: 1 });
                    expect(await warnings(page)).toBe(warned);

                    // La seconde frappe coûte une action, comme avant
                    if (a > 0) await play(page, gm, fight, strike, { base: a - 1, reserved: [0], rea: 0, taken: 2 });

                    // Le tour suivant du personnage efface la réserve
                    await gm.evaluate(async (id) => {
                        const combat = (game as any).combat;
                        await combat.setCurrentTurnFromCombatant(combat.combatants.get(id));
                    }, fight.combatantId);
                    await expect.poll(() => record(gm, fight)).toEqual({ base: 3, reserved: [], rea: 1, taken: 0 });
                });
            });
        }

        test(`frappe à distance après la réaction : une action, la réserve reste, puis se perd au tour, en ${role}`, async ({ gmSession, playerSession }) => {
            const gm = gmSession.page;
            const session: Session = role === 'MJ' ? gmSession : playerSession;
            await scenario(session, gm, 'warn', async () => {
                const reaction = await action(gm, REACTION);
                const strike = await weaponStrike(gm, 'ranged');
                const fight = await newFight(gm, CHARACTER);
                await offTurn(gm, fight, 3);
                await play(session.page, gm, fight, reaction, { base: 3, reserved: [1], rea: 0, taken: 0 });
                await play(session.page, gm, fight, strike, { base: 2, reserved: [1], rea: 0, taken: 1 });
                await gm.evaluate(async (id) => {
                    const combat = (game as any).combat;
                    await combat.setCurrentTurnFromCombatant(combat.combatants.get(id));
                }, fight.combatantId);
                await expect.poll(() => record(gm, fight)).toEqual({ base: 3, reserved: [], rea: 1, taken: 0 });
            });
        });
    }

    for (const role of ['MJ', 'joueur'] as const) {
        test(`adversaire : la frappe à distance coûte une action, la frappe de mêlée est payée par la réaction, en ${role}`, async ({ gmSession, playerSession }) => {
            const gm = gmSession.page;
            const session: Session = role === 'MJ' ? gmSession : playerSession;
            await scenario(session, gm, 'warn', async () => {
                const foe = await adversary(gm, ['meleeStrike', 'rangedStrike']);
                const [melee, ranged] = foe.ids;
                const reaction = await systemAction(gm, REACTION, foe.name);
                const fight = await newFight(gm, foe.name);
                await offTurn(gm, fight, 3);
                await play(session.page, gm, fight, reaction, { base: 3, reserved: [1], rea: 0, taken: 0 });
                await play(session.page, gm, fight, ranged, { base: 2, reserved: [1], rea: 0, taken: 1 });
                await play(session.page, gm, fight, melee, { base: 2, reserved: [0], rea: 0, taken: 2 });
            });
        });

        test(`adversaire : une attaque à allonge sans préfixe de frappe est payée par la réaction, en ${role}`, async ({ gmSession, playerSession }) => {
            const gm = gmSession.page;
            const session: Session = role === 'MJ' ? gmSession : playerSession;
            await scenario(session, gm, 'block', async () => {
                const foe = await adversary(gm, ['meleeOther']);
                const reaction = await systemAction(gm, REACTION, foe.name);
                const fight = await newFight(gm, foe.name);
                await offTurn(gm, fight, 0);
                await play(session.page, gm, fight, reaction, { base: 0, reserved: [1], rea: 0, taken: 0 });
                const warned = await warnings(session.page);
                await play(session.page, gm, fight, foe.ids[0], { base: 0, reserved: [0], rea: 0, taken: 1 });
                expect(await warnings(session.page)).toBe(warned);
            });
        });
    }

    test('frappe sans la réaction : une action, comme avant ; réaction rendue : réserve retirée', async ({ gmSession }) => {
        const gm = gmSession.page;
        await scenario(gmSession, gm, 'warn', async () => {
            const reaction = await action(gm, REACTION);
            const strike = await weaponStrike(gm, 'melee');
            const fight = await newFight(gm, CHARACTER);
            await offTurn(gm, fight, 3);
            await play(gm, gm, fight, strike, { base: 2, reserved: [], rea: 1, taken: 1 });
            await play(gm, gm, fight, reaction, { base: 2, reserved: [1], rea: 0, taken: 1 });
            await gm.evaluate(async (id) => {
                const combatant = (game as any).combat.combatants.get(id);
                await combatant.removeReaction(combatant.reactionsUsed[0]);
            }, fight.combatantId);
            await expect.poll(() => record(gm, fight)).toEqual({ base: 2, reserved: [], rea: 1, taken: 1 });
        });
    });
});
