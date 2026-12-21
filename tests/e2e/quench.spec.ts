// Lots Quench du fork, lancés dans la page du MJ (les lots de l'amont échouent déjà sur l'amont non modifié).
import { GENERATION, GM, MODULE_ID } from './constants';
import { join, leave, moduleErrors } from './foundry';
import { expect, test } from '@playwright/test';

for (const [batch, count] of [['action-movement', 8], ['action-rules', 8], ['triggered', 6], ['afflicted', 5], ['turn-states', 5]] as const) test(`lot Quench ${batch} : ${count} sur ${count}`, async ({ browser }) => {
    // Le système non porté refuse en V14 les actions d'essai de ce lot (comme `triggered.spec.ts`).
    test.skip(GENERATION !== 13 && batch === 'triggered', 'actions d’essai refusées par le système en Foundry 14');
    // Le lot crée ses jetons sur la scène affichée : avec canvas.
    const gm = await join(browser, process.env.E2E_BASE_URL!, GM, { canvas: true });
    const report = await gm.page.evaluate(async (id) => {
        const g = globalThis as any;
        const done = new Promise<string>((resolve) => g.Hooks.once('quenchReports', ({ json }: { json: string }) => resolve(json)));
        // Le rapporteur écrit dans sa fenêtre : elle doit être ouverte avant le lancement.
        await g.quench.app.render({ force: true });
        await g.quench.runBatches(id);
        return JSON.parse(await done);
    }, `${MODULE_ID}.internal.${batch}`);

    const failures = report.failures.map((t: any) => `${t.fullTitle} : ${t.err?.message}`);
    expect(failures).toEqual([]);
    expect(report.stats).toMatchObject({ passes: count, failures: 0, pending: 0 });
    expect(moduleErrors(gm)).toEqual([]);
    await leave(gm);
});
