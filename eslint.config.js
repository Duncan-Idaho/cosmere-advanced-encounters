import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// Règles que le code amont ne respecte pas : averties plutôt que corrigées, pour ne pas le réécrire.
const reglesAmont = [
    'no-var',
    'prefer-const',
    '@typescript-eslint/ban-ts-comment',
    '@typescript-eslint/no-empty-object-type',
    '@typescript-eslint/no-explicit-any',
    '@typescript-eslint/no-namespace',
    '@typescript-eslint/no-non-null-asserted-optional-chain',
    '@typescript-eslint/no-unsafe-function-type',
    '@typescript-eslint/no-unused-expressions',
    '@typescript-eslint/no-unused-vars',
];

export default tseslint.config(
    // src/declarations : types copiés du système, que l'analyseur refuse (`implements` avant `extends`).
    { ignores: ['build/**', 'src/declarations/**', '.cache/**', 'test-results/**', 'tests/e2e/lanceur/**', 'tests/e2e/kit/**'] },
    js.configs.recommended,
    ...tseslint.configs.recommended,
    {
        rules: Object.fromEntries(reglesAmont.map((regle) => [regle, 'warn'])),
    },
    {
        // Scripts Node
        files: ['**/*.js', '**/*.mjs'],
        languageOptions: {
            globals: { console: 'readonly', process: 'readonly', URL: 'readonly' },
        },
    },
);
