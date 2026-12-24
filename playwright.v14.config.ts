// Le même banc sur Foundry 14, par le service, avec le système Cosmere porté qu'il fournit pour cette génération. Sans
// les modules de règles, que le service n'a pas encore en V14 : les essais sur contenu réel restent en V13.
process.env.E2E_FOUNDRY = '14';

const { default: base } = await import('./playwright.config');

export default {
    ...base,
    testIgnore: ['release/**', 'content.spec.ts'],
    outputDir: 'test-results/v14',
};
