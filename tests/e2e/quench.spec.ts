// Lot Quench du fork, lancé dans la page du MJ (les lots de l'amont échouent déjà sur l'amont non modifié).
import { GM, MODULE_ID } from './constants';
import { join, leave, moduleErrors } from './foundry';
import { expect, test } from '@playwright/test';

test('lot Quench du déplacement par action : 8 sur 8', async ({ browser }) => {
    // Le lot crée ses jetons sur la scène affichée : avec canvas.
    const gm = await join(browser, process.env.E2E_BASE_URL!, GM, { canvas: true });
    const report = await gm.page.evaluate(async (batch) => {
        const g = globalThis as any;
        const done = new Promise<string>((resolve) => g.Hooks.once('quenchReports', ({ json }: { json: string }) => resolve(json)));
        // Le rapporteur écrit dans sa fenêtre : elle doit être ouverte avant le lancement.
        await g.quench.app.render({ force: true });
        await g.quench.runBatches(batch);
        return JSON.parse(await done);
    }, `${MODULE_ID}.internal.action-movement`);

    const failures = report.failures.map((t: any) => `${t.fullTitle} : ${t.err?.message}`);
    expect(failures).toEqual([]);
    expect(report.stats).toMatchObject({ passes: 8, failures: 0, pending: 0 });
    expect(moduleErrors(gm)).toEqual([]);
    await leave(gm);
});
