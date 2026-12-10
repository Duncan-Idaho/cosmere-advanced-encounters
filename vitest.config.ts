import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

const chemin = (relatif: string) => fileURLToPath(new URL(relatif, import.meta.url));

// Essais unitaires, sans Foundry. Les essais en jeu (Quench) sont dans src/module/tests/.
export default defineConfig({
    test: {
        include: ['tests/unit/**/*.test.ts'],
    },
    resolve: {
        // Mêmes alias que tsconfig.json
        alias: {
            '@src': chemin('./src'),
            '@module': chemin('./src/module'),
            '@system': chemin('./src/declarations/cosmere-rpg'),
        },
    },
});
