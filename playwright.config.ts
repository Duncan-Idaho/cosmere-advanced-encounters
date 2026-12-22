// Banc en jeu, sur le poste seulement (pas en CI) : par le service de bancs, kit dans tests/e2e/kit/ (voir CLAUDE.md,
// « Bancs »).
import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: 'tests/e2e',
    // L'essai d'une release publiée a sa propre configuration.
    testIgnore: ['release/**'],
    globalSetup: './tests/e2e/global-setup.ts',
    // Un banc = un monde : les essais passent un par un.
    workers: 1,
    fullyParallel: false,
    timeout: 180_000,
    expect: { timeout: 20_000 },
    // Le reporter du kit envoie l'avancement au service (page du service, GET /suivi/<nom>).
    reporter: [['list'], ['./tests/e2e/kit/reporter.mjs']],
    // Traces gardées seulement pour un essai en échec.
    use: {
        trace: 'retain-on-failure',
        screenshot: 'only-on-failure',
        // Le canevas de Foundry sur la carte graphique du poste (ANGLE, Direct3D 11) : sans ces options, Chromium sans
        // écran le dessine en logiciel (SwiftShader), à quelques images par seconde, et la page, saturée, ralentit
        // chaque geste (mesuré : 7 images/s, `evaluate` 142 ms, clic 1,7 s ; avec la carte : 60 images/s, 1 ms,
        // 0,34 s). Sans carte graphique, Chromium revient seul au rendu logiciel.
        launchOptions: { args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--enable-gpu-rasterization'] },
    },
    outputDir: 'test-results',
});
