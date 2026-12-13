// Noms partagés par la mise en place et les essais.
/** Génération de Foundry du banc : 13, ou 14 (`playwright.v14.config.ts`). */
export const GENERATION = Number(process.env.E2E_FOUNDRY ?? 13);
export const MODULE_ID = 'cosmere-advanced-encounters';
export const FIXTURES_ID = 'cae-e2e-fixtures';
export const WORLD = 'demo';
export const GM = 'Gamemaster';
export const PLAYER = 'Joueur démo';
export const CHARACTER = 'Personnage démo';

/** Modules de règles (contenu sous licence), installés depuis la source à chaque mise en place. */
export const CONTENT_MODULES = [
    'cosmere-rpg-stormlight-handbook',
    'cosmere-rpg-stormlight-worldguide',
    'cosmere-rpg-mistborn-handbook',
    'cosmere-rpg-mistborn-worldguide',
];
