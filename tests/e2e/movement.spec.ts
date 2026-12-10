// Le déplacement ajouté par une action, joué depuis la fiche, à la souris, en MJ puis en joueur.
import type { Page } from '@playwright/test';
import { refill, SYSTEM_FULL_SPEED, systemAction, testAction, walkSpeed } from './actions';
import { CHARACTER } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, type Session } from './foundry';
import { answerPopup, closeWindows, movementPopup, newFight, state, useAction, useFromSheet, type Fight } from './play';

for (const role of ['MJ', 'joueur'] as const) {
    test.describe(`en ${role}`, () => {
        let gm: Page;
        let page: Page;
        let session: Session;
        let fight: Fight;
        let errorsBefore: number;

        test.beforeEach(async ({ gmSession, playerSession }) => {
            gm = gmSession.page;
            session = role === 'MJ' ? gmSession : playerSession;
            page = session.page;
            errorsBefore = moduleErrors(session).length + moduleErrors(gmSession).length;
            await refill(gm);
            fight = await newFight(gm, CHARACTER);
            await expect.poll(() => state(page, fight)).toMatchObject({ actions: 3, walk: 0 });
        });

        test.afterEach(async ({ gmSession }) => {
            await closeWindows(page);
            expect(moduleErrors(session).length + moduleErrors(gmSession).length).toBe(errorsBefore);
        });

        test('le déplacement de base ouvre la vitesse du mode', async () => {
            const speed = await walkSpeed(gm);
            expect(speed).toBeGreaterThan(0);
            await useAction(page, fight, await systemAction(gm, SYSTEM_FULL_SPEED));
            // Le MJ voit le budget arriver.
            await expect.poll(() => state(gm, fight)).toEqual({ walk: speed, fly: 0, actions: 2, reactions: 1 });
        });

        test("une action absente de la liste n'ouvre rien", async () => {
            const seen = await useAction(page, fight, await testAction(gm, 'cae-e2e-unknown'));
            expect(seen).toEqual(['consume', 'roll']);
            await page.waitForTimeout(1000);
            await expect(movementPopup(page)).toHaveCount(0);
            await expect.poll(() => state(gm, fight)).toEqual({ walk: 0, fly: 0, actions: 2, reactions: 1 });
        });

        test("une action enregistrée par l'API ouvre son montant", async () => {
            const seen = await useAction(page, fight, await testAction(gm, 'cae-e2e-fixed'));
            expect(seen).toEqual(['consume', 'roll']);
            await expect.poll(() => state(gm, fight)).toEqual({ walk: 35, fly: 0, actions: 2, reactions: 1 });
        });

        test('montant variable : la popup, préremplie en cases, validée', async () => {
            const seen = await useAction(page, fight, await testAction(gm, 'cae-e2e-ask'));
            expect(seen).toEqual(['consume', 'roll', 'movement']);
            // Chez celui qui a agi, et chez lui seul.
            if (role === 'joueur') await expect(movementPopup(gm)).toHaveCount(0);
            await expect(movementPopup(page).locator('input[name="squares"]')).toHaveValue('4');
            // L'action est décomptée sans attendre la réponse.
            await expect.poll(() => state(gm, fight)).toMatchObject({ walk: 0, actions: 2 });
            await answerPopup(page, { squares: '3' });
            await expect.poll(() => state(gm, fight)).toMatchObject({ walk: 15 });
        });

        test("montant variable : « aucun » n'ajoute rien", async () => {
            await useAction(page, fight, await testAction(gm, 'cae-e2e-ask'));
            await answerPopup(page, 'none');
            await page.waitForTimeout(1000);
            await expect.poll(() => state(gm, fight)).toEqual({ walk: 0, fly: 0, actions: 2, reactions: 1 });
        });

        test('dialogue du système fermé : rien de décompté, pas de popup', async () => {
            await useFromSheet(page, fight, await testAction(gm, 'cae-e2e-ask'));
            const dialog = page.locator('[id$=".consume"]');
            await dialog.locator('button[data-action="close"]').click();
            await expect(dialog).toHaveCount(0);
            await page.waitForTimeout(1000);
            await expect(movementPopup(page)).toHaveCount(0);
            await expect.poll(() => state(gm, fight)).toEqual({ walk: 0, fly: 0, actions: 3, reactions: 1 });
        });
    });
}
