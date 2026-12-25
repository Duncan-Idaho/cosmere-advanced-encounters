// Noms partagés par la mise en place et les essais.
/** Génération de Foundry du banc : 13, ou 14 (`playwright.v14.config.ts`). */
export const GENERATION = Number(process.env.E2E_FOUNDRY ?? 13);
export const MODULE_ID = 'cosmere-advanced-encounters';
/** Le socle, que le module exige. */
export const ENHANCED_SYSTEM = 'cosmere-enhanced-system';
/** Le banc joue la dernière version d'avant le socle (`playwright.baseline.config.ts`). */
export const BASELINE = !!process.env.E2E_BASELINE;
export const FIXTURES_ID = 'cae-e2e-fixtures';
export const WORLD = 'demo';
export const GM = 'Gamemaster';
export const PLAYER = 'Joueur démo';
/** Un second joueur, connecté seulement par `no-gm.spec.ts`. */
export const SECOND_PLAYER = 'Second joueur démo';
export const CHARACTER = 'Personnage démo';

/**
 * Drapeaux de marque du kit de banc (`flags.world.banc`) : tout document créé par un essai les porte, et la remise à
 * zéro du kit le supprime après l'essai. Une seule valeur pour tous les essais : la marque est posée dans les aides,
 * dans la page, et la remise à zéro ne regarde que sa présence.
 */
export const MARK = { world: { banc: 'cae-e2e' } };

/** Modules de règles (contenu sous licence), installés depuis la source à chaque mise en place. */
export const CONTENT_MODULES = [
    'cosmere-rpg-stormlight-handbook',
    'cosmere-rpg-stormlight-worldguide',
    'cosmere-rpg-mistborn-handbook',
    'cosmere-rpg-mistborn-worldguide',
];
