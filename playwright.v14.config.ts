// Le même banc sur Foundry 14, hors service : le service n'a pas de système Cosmere pour Foundry 14, ce banc garde son
// instance (tests/e2e/global-setup.v14.ts), avec le système 3.1.2 au manifeste ouvert. Sans les modules de règles, qui
// déclarent `maximum: "13"` : les essais sur contenu réel restent en V13.
process.env.E2E_FOUNDRY = '14';

const { default: base } = await import('./playwright.config');

export default {
    ...base,
    globalSetup: './tests/e2e/global-setup.v14.ts',
    reporter: 'list',
    testIgnore: ['release/**', 'content.spec.ts'],
    outputDir: 'test-results/v14',
};
