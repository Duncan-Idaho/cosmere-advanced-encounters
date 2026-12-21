// Disoriented : vision du jeton réduite au rayon des sens, vue sur l'écran du joueur (jetons visibles, captures).
import type { Page } from '@playwright/test';
import { CHARACTER, MARK, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, nextFrames, settled, type Session } from './foundry';

const SETTING = 'disorientedVision';

/** Scène à jouer : un jeton du personnage au centre, une cible inconnue du joueur à 5 ft et une à 30 ft. */
async function setUp(gm: Page, { tokenVision, globalLight }: { tokenVision: boolean; globalLight: boolean }) {
    await gm.evaluate(
        async ({ character, tokenVision, globalLight, moduleId, mark }) => {
            const g = game as any;
            const win = globalThis as any;
            await g.settings.set(moduleId, 'disorientedVision', false);
            for (const status of [...g.actors.getName(character).statuses]) {
                await g.actors.getName(character).toggleStatusEffect(status, { active: false });
            }
            for (const combat of [...g.combats]) await combat.delete();
            const scene = g.scenes.active;
            await scene.update({ tokenVision, 'environment.globalLight.enabled': globalLight, fog: { exploration: false } });
            await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));
            const actor = g.actors.getName(character);
            await actor.update({ 'system.attributes.awa.value': 2 });
            let target = g.actors.getName('Cible');
            if (!target) target = await win.Actor.create({ name: 'Cible', type: 'adversary', ownership: { default: 0 }, flags: mark });
            const mine = await actor.getTokenDocument({ x: 1000, y: 1000, actorLink: true }, { parent: scene });
            const near = await target.getTokenDocument({ x: 1100, y: 1000 }, { parent: scene });
            const far = await target.getTokenDocument({ x: 1600, y: 1000 }, { parent: scene });
            const marked = (t: any) => ({ ...t.toObject(), flags: { ...t.flags, ...mark } });
            await scene.createEmbeddedDocuments('Token', [marked(mine), marked(near), marked(far)]);
        },
        { character: CHARACTER, tokenVision, globalLight, moduleId: MODULE_ID, mark: MARK },
    );
}

const setStatus = (gm: Page, active: boolean) =>
    gm.evaluate(
        async ({ name, active }) => {
            await (game as any).actors.getName(name).toggleStatusEffect('disoriented', { active });
        },
        { name: CHARACTER, active },
    );

/** Vision du jeton du personnage, telle qu'enregistrée. */
const tokenVision = (gm: Page) =>
    gm.evaluate(() => {
        const t = (game as any).scenes.active.tokens.find((t: any) => t.name !== 'Cible')._source;
        return { sight: t.sight, detectionModes: t.detectionModes, flags: t.flags['cosmere-advanced-encounters']?.disorientedVision };
    });

/** Le MJ a fini ce que le changement déclenche, et le joueur l'a reçu et redessiné. */
async function quiet(gm: Page, player: Page): Promise<void> {
    await settled(gm, player);
    await nextFrames(player);
}

/** Jetons de la cible que le client du joueur affiche. */
const visibleTargets = (page: Page) =>
    page.evaluate(() =>
        (canvas as any).tokens.placeables
            .filter((t: any) => t.name === 'Cible' && t.isVisible)
            .map((t: any) => t.document.x)
            .sort((a: number, b: number) => a - b),
    );

for (const config of [
    { name: 'scène sans vision des jetons, lumière globale', tokenVision: false, globalLight: true },
    { name: 'scène avec vision des jetons, lumière globale', tokenVision: true, globalLight: true },
]) {
    test.describe(config.name, () => {
        let gm: Page;
        let player: Page;
        let gmSession: Session;
        let playerSession: Session;

        test.beforeEach(async ({ gmSession: g, playerSession: p }) => {
            gmSession = g;
            playerSession = p;
            gm = g.page;
            player = p.page;
            await setUp(gm, config);
            await expect.poll(() => player.evaluate(() => (canvas as any).tokens?.placeables.length)).toBe(3);
        });

        test.afterEach(async () => {
            await gm.evaluate(
                async ({ name, moduleId }) => {
                    const g = game as any;
                    await g.actors.getName(name).toggleStatusEffect('disoriented', { active: false });
                    await g.settings.set(moduleId, 'disorientedVision', false);
                    await g.scenes.active.update({ tokenVision: false });
                },
                { name: CHARACTER, moduleId: MODULE_ID },
            );
            expect(moduleErrors(gmSession)).toEqual([]);
            expect(moduleErrors(playerSession)).toEqual([]);
        });

        test('Disoriented : le joueur ne voit que 10 ft', async () => {
            const info = test.info();
            await gm.evaluate(async (id) => (game as any).settings.set(id, 'disorientedVision', true), MODULE_ID);
            await quiet(gm, player);
            const before = await visibleTargets(player);
            const original = await tokenVision(gm);
            await setStatus(gm, true);
            await expect.poll(() => visibleTargets(player)).toEqual([1100]);
            await player.screenshot({ path: info.outputPath('joueur-disoriented.png') });
            await gm.screenshot({ path: info.outputPath('mj-disoriented.png') });
            const seen = await visibleTargets(player);
            expect(seen).toEqual([1100]);
            const sceneVision = await gm.evaluate(() => (game as any).scenes.active._source.tokenVision);
            expect(sceneVision).toBe(config.tokenVision);
            // Le MJ voit tout.
            expect(await visibleTargets(gm)).toEqual([1100, 1600]);
            await setStatus(gm, false);
            await expect.poll(() => visibleTargets(player)).toEqual(before);
            // Valeurs du jeton identiques à celles d'avant, drapeau retiré.
            await expect.poll(() => tokenVision(gm)).toEqual(original);
        });

        test('Awareness 9 : aucun changement', async () => {
            await gm.evaluate(async (name) => (game as any).actors.getName(name).update({ 'system.attributes.awa.value': 9 }), CHARACTER);
            await gm.evaluate(async (id) => (game as any).settings.set(id, 'disorientedVision', true), MODULE_ID);
            await quiet(gm, player);
            const before = await visibleTargets(player);
            await setStatus(gm, true);
            await quiet(gm, player);
            expect(await visibleTargets(player)).toEqual(before);
            expect((await tokenVision(gm)).flags).toBeUndefined();
        });

        test('réglage coupé : rien', async () => {
            const before = await visibleTargets(player);
            await setStatus(gm, true);
            await quiet(gm, player);
            expect(await visibleTargets(player)).toEqual(before);
            expect((await tokenVision(gm)).flags).toBeUndefined();
        });
    });
}
