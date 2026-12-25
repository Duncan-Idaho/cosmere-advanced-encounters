// Le même banc sur Foundry 14, par le service, avec le système Cosmere porté et les modules de règles qu'il fournit pour
// cette génération.
process.env.E2E_FOUNDRY = '14';

const { default: base } = await import('./playwright.config');

export default {
    ...base,
    outputDir: 'test-results/v14',
};
