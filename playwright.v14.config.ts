// Le même banc sur Foundry 14, avec le système 3.1.2 au manifeste ouvert (tests/e2e/instance.ts). Sans les modules de
// règles, qui déclarent `maximum: "13"` : les essais sur contenu réel restent en V13.
process.env.E2E_FOUNDRY = '14';

const { default: base } = await import('./playwright.config');

export default { ...base, testIgnore: ['release/**', 'content.spec.ts'], outputDir: 'test-results/v14' };
