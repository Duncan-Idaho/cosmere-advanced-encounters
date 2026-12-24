// Lots Quench du fork, lancés dans la page du MJ (les lots de l'amont échouent déjà sur l'amont non modifié).
import { MODULE_ID } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors } from './foundry';

for (const [batch, count] of [['action-movement', 8], ['action-rules', 8], ['triggered', 6], ['afflicted', 5], ['turn-states', 5]] as const) test(`lot Quench ${batch} : ${count} sur ${count}`, async ({ gmSession: gm }) => {
    // La session MJ du worker (avec canvas : le lot crée ses jetons sur la scène affichée).
    const errorsBefore = moduleErrors(gm).length;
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
    expect(moduleErrors(gm).slice(errorsBefore)).toEqual([]);
});
