// Banc en jeu, sur le poste seulement (pas en CI) : voir tests/e2e/global-setup.ts et le README.
import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: 'tests/e2e',
    // L'essai d'une pré-release publiée a sa propre configuration.
    testIgnore: ['release/**'],
    globalSetup: './tests/e2e/global-setup.ts',
    // Un seul monde partagé : les essais passent un par un.
    workers: 1,
    fullyParallel: false,
    timeout: 180_000,
    expect: { timeout: 20_000 },
    reporter: 'list',
    outputDir: 'test-results',
});
