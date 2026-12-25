// La 1.3.1.20 publiée, sans le socle, joue les scénarios de `parity.spec.ts` et en écrit le relevé (`parity.json`), auquel
// le banc ordinaire compare le module. À rejouer seulement quand les scénarios changent.
process.env.E2E_BASELINE = '1';

const { default: base } = await import('./playwright.config');

export default { ...base, testIgnore: ['release/**'], testMatch: ['parity.spec.ts'], outputDir: 'test-results/baseline' };
