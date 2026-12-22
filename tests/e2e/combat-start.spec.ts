// Début de combat au bouton du tracker : en V14, le registre des effets actifs du cœur
// doit être prévenu (`startCombat` du module n'appelle pas son parent).
import type { Page } from '@playwright/test';
import { GENERATION, MARK } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors } from './foundry';

const HERO = 'Banc début de combat';

/** Combat neuf, non commencé, avec un adversaire ; l'onglet Combat ouvert. */
async function prepare(gm: Page): Promise<void> {
    await gm.evaluate(async ({ name, mark }) => {
        const g = game as any;
        const win = globalThis as any;
        for (const combat of [...g.combats]) await combat.delete();
        const scene = g.scenes.active;
        if (win.canvas.scene?.id !== scene.id) await scene.view();
        await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));
        await g.actors.getName(name)?.delete();
        const actor = await win.Actor.create({ name, type: 'adversary', flags: mark });
        const prototype = await actor.getTokenDocument({ x: 500, y: 500, actorLink: true }, { parent: scene });
        const [token] = await scene.createEmbeddedDocuments('Token', [{ ...prototype.toObject(), flags: { ...prototype.flags, ...mark } }]);
        const combat = await win.Combat.create({ scene: scene.id, active: true });
        await combat.createEmbeddedDocuments('Combatant', [{ tokenId: token.id, sceneId: scene.id, actorId: actor.id }]);
    }, { name: HERO, mark: MARK });
    if (!(await gm.locator('#combat li.combatant').first().isVisible())) {
        await gm.locator('#sidebar [data-tab="combat"]').first().click();
    }
    await expect(gm.locator('#combat li.combatant')).toHaveCount(1);
}

test.describe('début de combat', () => {
    test.skip(GENERATION < 14, 'registre des effets actifs : Foundry 14');

    let errorsBefore: number;

    test.beforeEach(({ gmSession }) => {
        errorsBefore = moduleErrors(gmSession).length;
    });

    test.afterEach(({ gmSession }) => {
        expect(moduleErrors(gmSession).length).toBe(errorsBefore);
    });

    test('un effet qui expire au début du combat expire au clic', async ({ gmSession }) => {
        const gm = gmSession.page;
        await prepare(gm);
        const uuid = await gm.evaluate(async (name) => {
            const actor = (game as any).actors.getName(name);
            const [effect] = await actor.createEmbeddedDocuments('ActiveEffect', [
                { name: 'Banc jusqu’au combat', duration: { value: 0, units: 'rounds', expiry: 'combatStart' } },
            ]);
            return effect.uuid as string;
        }, HERO);
        const expired = () => gm.evaluate((id) => (globalThis as any).fromUuidSync(id).duration.expired as boolean, uuid);
        expect(await expired()).toBe(false);

        await gm.locator('#combat [data-action="startCombat"]').click();

        await expect.poll(expired).toBe(true);
        // Le début de combat du module reste le sien : personne n'a encore le tour.
        expect(await gm.evaluate(() => (game as any).combat.turn)).toBeNull();
    });
});
