// Le banc avec Cosmere Advanced Cards en plus (un banc à part du service, global-setup.ts) : seul `cards.spec.ts` s'y joue,
// l'essai de la reprise de conscience avec la carte « retirer Unconscious » de ce module.
process.env.E2E_CARDS = '1';

const { default: base } = await import('./playwright.config');

export default { ...base, testIgnore: ['release/**'], testMatch: ['cards.spec.ts'], outputDir: 'test-results/cards' };
