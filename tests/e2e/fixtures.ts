// Une session MJ et une session joueur, ouvertes une fois pour tous les essais (le MJ d'abord).
import { test as base } from '@playwright/test';
import { GM, PLAYER } from './constants';
import { join, leave, type Session } from './foundry';

interface WorkerFixtures {
    gmSession: Session;
    playerSession: Session;
}

export const test = base.extend<object, WorkerFixtures>({
    gmSession: [
        async ({ browser }, use) => {
            const session = await join(browser, process.env.E2E_BASE_URL!, GM, { canvas: true });
            await use(session);
            await leave(session);
        },
        { scope: 'worker' },
    ],
    playerSession: [
        // La session MJ est demandée pour l'ordre de connexion : le module compte sur un MJ actif.
        async ({ browser, gmSession }, use) => {
            void gmSession;
            const session = await join(browser, process.env.E2E_BASE_URL!, PLAYER, { canvas: true });
            await use(session);
            await leave(session);
        },
        { scope: 'worker' },
    ],
});

export { expect } from '@playwright/test';
