// Réaction sans objet prise par l'API : le tracker la montre sous son nom, un clic la rend. En MJ puis en joueur.
import type { Page } from '@playwright/test';
import { refill } from './actions';
import { CHARACTER, MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors } from './foundry';
import { newFight, state } from './play';

const NAME = 'Banc réaction';

for (const role of ['MJ', 'joueur'] as const) {
    test(`réaction décomptée par l’API puis rendue à la souris, en ${role}`, async ({ gmSession, playerSession }) => {
        const gm: Page = gmSession.page;
        const session = role === 'MJ' ? gmSession : playerSession;
        const page = session.page;
        const errorsBefore = moduleErrors(session).length;
        await gm.evaluate((moduleId) => (game.settings as any).set(moduleId, 'playersCanRestoreActions', true), MODULE_ID);
        await refill(gm);
        const fight = await newFight(gm, CHARACTER);
        await expect.poll(() => page.evaluate((id) => !!(game as any).combat?.combatants.get(id), fight.combatantId)).toBe(true);

        const use = () =>
            page.evaluate(
                async ({ id, moduleId, name }) => {
                    const api = (game as any).modules.get(moduleId).api;
                    const combatant = (game as any).combat.combatants.get(id);
                    return [await api.useReaction(combatant, { name }), api.getRemainingReactions(combatant)];
                },
                { id: fight.combatantId, moduleId: MODULE_ID, name: NAME },
            );
        expect(await use()).toEqual([true, 0]);
        expect(await use()).toEqual([false, 0]);

        const row = page.locator(`#combat li.combatant[data-combatant-id="${fight.combatantId}"]`);
        if (!(await row.isVisible())) await page.locator('#sidebar [data-tab="combat"]').first().click();
        const used = row.locator(`button[data-action="restoreReaction"][action-name="${NAME}"]`);
        await used.hover();
        await expect(page.locator('#tooltip')).toContainText(NAME);
        await used.click();
        await expect(used).toHaveCount(0);
        await expect.poll(async () => (await state(gm, fight))?.reactions).toBe(1);
        expect(moduleErrors(session).length).toBe(errorsBefore);
    });
}
