// Essai d'installation d'une pré-release publiée, par l'URL de son manifeste (MANIFEST_URL).
import { defineConfig } from '@playwright/test';

export default defineConfig({
    testDir: 'tests/e2e/release',
    workers: 1,
    timeout: 900_000,
    expect: { timeout: 30_000 },
    reporter: 'list',
    outputDir: 'test-results/release',
});
