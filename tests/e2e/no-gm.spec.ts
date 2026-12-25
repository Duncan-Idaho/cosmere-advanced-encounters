// Sans MJ : il quitte vraiment le monde (page sur `about:blank`). Le joueur continue de jouer son personnage : l'action
// part et se décompte, et ce qu'un état prend suit. Un second joueur, qui possède aussi le personnage, regarde : il ne doit
// rien écrire. Les étapes de tour (remise à zéro, fin de Surprised, dégâts d'Afflicted) restent au MJ.
import type { Browser, Page } from '@playwright/test';
import { SYSTEM_FULL_SPEED, systemAction, walkSpeed } from './actions';
import { CHARACTER, ENHANCED_SYSTEM, GM, MARK, MODULE_ID, PLAYER, SECOND_PLAYER } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, settled, type Session } from './foundry';
import { attendrePret, connecter, quitter } from './kit/foundry.mjs';
import { type Fight, newFight, state, useAction, useFromSheet } from './play';

const activeGM = (page: Page) => page.evaluate(() => ((game as any).users.activeGM?.name ?? null) as string | null);

/** Les écritures de combattant vues dans cette page, par leur auteur. */
const listen = (page: Page) =>
    page.evaluate((id) => {
        const g = globalThis as any;
        g.caeWrites = [];
        g.Hooks.on('updateCombatant', (_c: any, data: any, _o: any, user: string) => {
            for (const key of Object.keys(data.flags?.[id] ?? {})) g.caeWrites.push(`${key} ${g.game.users.get(user).name}`);
        });
    }, MODULE_ID);

const ownership = (gm: Page, level: number) =>
    gm.evaluate(
        async ({ name, user, level }) => {
            const g = game as any;
            await g.actors.getName(name).update({ [`ownership.${g.users.getName(user).id}`]: level });
        },
        { name: CHARACTER, user: SECOND_PLAYER, level },
    );

/** Le MJ part, le second joueur arrive ; à la fin, le MJ revient, pour la remise à zéro. */
async function withoutGM(browser: Browser, gm: Page, player: Page, play: (second: Page) => Promise<void>): Promise<void> {
    await ownership(gm, 3);
    await settled(gm, player);
    const url = process.env.FOUNDRY_BANCS_INSTANCE!;
    let second: Awaited<ReturnType<typeof connecter>> | undefined;
    try {
        second = await connecter(browser, url, SECOND_PLAYER, { canvas: true });
        await second.page.waitForFunction(() => (globalThis as any).canvas.ready === true);
        await gm.goto('about:blank');
        for (const page of [player, second.page]) await expect.poll(() => activeGM(page)).toBeNull();
        await listen(second.page);
        await play(second.page);
        expect(second.erreurs.filter((e: string) => e.includes(MODULE_ID))).toEqual([]);
    } finally {
        await quitter(second);
        await gm.goto(new URL('/game', url).href);
        await attendrePret(gm);
        await gm.waitForFunction(() => (globalThis as any).canvas.ready === true);
        await expect.poll(() => activeGM(player)).toBe(GM);
        await ownership(gm, 0);
    }
}

const writes = (page: Page): Promise<string[]> => page.evaluate(() => (globalThis as any).caeWrites.splice(0));

/** Un état posé ou retiré par le joueur, comme par la palette de son jeton. */
const toggle = (page: Page, status: string, active: boolean) =>
    page.evaluate(async ({ name, status, active }) => void (await (game as any).actors.getName(name).toggleStatusEffect(status, { active })), { name: CHARACTER, status, active });

const look = (page: Page, { combatantId }: Fight) =>
    page.evaluate(
        ({ id, moduleId }) => {
            const c = (game as any).combat.combatants.get(id);
            return {
                states: [...c.actor.statuses].sort() as string[],
                free: (c.getFlag(moduleId, 'freeActionsUsed') ?? []).length as number,
            };
        },
        { id: combatantId, moduleId: MODULE_ID },
    );

/** Une action du compendium du socle, donnée au personnage. */
const giveAction = (gm: Page, systemId: string) =>
    gm.evaluate(
        async ({ pack, systemId, name, mark }) => {
            const g = game as any;
            const source = (await g.packs.get(`${pack}.actions`).getDocuments()).find((a: any) => a.system.id === systemId);
            const data = source.toObject();
            const [item] = await g.actors.getName(name).createEmbeddedDocuments('Item', [{ ...data, flags: { ...data.flags, ...mark } }]);
            return item.id as string;
        },
        { pack: ENHANCED_SYSTEM, systemId, name: CHARACTER, mark: MARK },
    );

test.describe('sans MJ connecté', () => {
    let gm: Page;
    let player: Page;
    let sessions: Session[];
    let before: number;
    let fight: Fight;
    let automation: unknown;
    const errors = () => sessions.reduce((sum, session) => sum + moduleErrors(session).length, 0);

    test.beforeEach(async ({ gmSession, playerSession }) => {
        [gm, player, sessions] = [gmSession.page, playerSession.page, [gmSession, playerSession]];
        before = errors();
        automation = await gm.evaluate(async (id) => {
            const g = game as any;
            await g.togglePause(false, { broadcast: true });
            const old = g.settings.get(id, 'automation');
            await g.settings.set(id, 'automation', { default: 'auto', rules: {} });
            return old;
        }, ENHANCED_SYSTEM);
        fight = await newFight(gm);
        await expect.poll(() => state(player, fight)).toMatchObject({ reactions: 1 });
    });

    test.afterEach(async () => {
        await gm.evaluate(
            async ({ id, automation, name }) => {
                const g = game as any;
                const actor = g.actors.getName(name);
                for (const status of [...actor.statuses]) await actor.toggleStatusEffect(status, { active: false });
                const ids = actor.effects.map((e: any) => e.id);
                if (ids.length) await actor.deleteEmbeddedDocuments('ActiveEffect', ids);
                await actor.update({ 'system.resources.hea.value': actor.system.resources.hea.max.value });
                await g.settings.set(id, 'automation', automation);
            },
            { id: ENHANCED_SYSTEM, automation, name: CHARACTER },
        );
        expect(errors()).toBe(before);
    });

    test('un état prend et rend la réaction, et réduit le déplacement restant : une seule écriture', async ({ browser }) => {
        const full = await walkSpeed(gm);
        const action = await systemAction(gm, SYSTEM_FULL_SPEED);
        await withoutGM(browser, gm, player, async (second) => {
            // L'action part et se décompte
            const { actions } = (await state(second, fight))!;
            await useAction(player, fight, action);
            await expect.poll(() => state(second, fight)).toMatchObject({ walk: full, actions: actions - 1 });
            await settled(player, second);
            await writes(second);

            await toggle(player, 'slowed', true);
            await expect.poll(() => state(second, fight)).toMatchObject({ walk: Math.ceil(full / 2) });
            await settled(player, second);
            const slowed = await writes(second);
            expect(slowed.filter((w) => w.startsWith('remainingMovementFromLastAction'))).toEqual([`remainingMovementFromLastAction ${PLAYER}`]);

            await toggle(player, 'stunned', true);
            await expect.poll(() => state(second, fight)).toMatchObject({ reactions: 0 });
            await settled(player, second);
            expect((await writes(second)).filter((w) => w.startsWith('reactionsUsed'))).toEqual([`reactionsUsed ${PLAYER}`]);

            await toggle(player, 'stunned', false);
            await expect.poll(() => state(second, fight)).toMatchObject({ reactions: 1 });
            await settled(player, second);
            expect((await writes(second)).filter((w) => w.startsWith('reactionsUsed'))).toEqual([`reactionsUsed ${PLAYER}`]);
        });
    });

    test('se relever, par le bouton du suivi : relevé, et décompté une fois', async ({ browser }) => {
        await giveAction(gm, 'ces-stand-up');
        await withoutGM(browser, gm, player, async (second) => {
            await toggle(player, 'prone', true);
            const row = player.locator(`#combat li.combatant[data-combatant-id="${fight.combatantId}"]`);
            if (!(await row.isVisible())) await player.locator('#sidebar [data-tab="combat"]').first().click();
            await row.locator('[data-action="standUp"]').click();
            await expect.poll(() => look(second, fight)).toMatchObject({ states: [], free: 1 });
            await settled(player, second);
            expect(await look(second, fight)).toMatchObject({ states: [], free: 1 });
        });
    });

    test('reprendre conscience, depuis la fiche : réveillé, et décompté une fois', async ({ browser }) => {
        const action = await giveAction(gm, 'ces-regain-consciousness');
        await withoutGM(browser, gm, player, async (second) => {
            await player.evaluate((name) => (game as any).actors.getName(name).update({ 'system.resources.hea.value': 0 }), CHARACTER);
            await expect.poll(() => look(second, fight)).toMatchObject({ states: ['prone', 'unconscious'] });
            await useFromSheet(player, fight, action);
            await expect.poll(() => look(second, fight)).toEqual({ states: ['prone'], free: 1 });
            await settled(player, second);
            expect(await look(second, fight)).toEqual({ states: ['prone'], free: 1 });
        });
    });
});
