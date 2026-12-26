// La réaction d'attaque d'opportunité n'a pas de jet : la frappe d'arme (ou à mains nues) qui la suit est payée par
// elle. Le module la réserve comme une action (groupe réservé d'une frappe, perdu au début du tour suivant).
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import { sha256Hex } from '../movement/sha256';
import type { ActionGroup } from '../documents/used-action';

/** Identifiant du filtre du groupe réservé. */
export const FREE_STRIKE_FILTER = 'cosmere-advanced-encounters.freeStrike';

const PREFIX = 'cosmere-advanced-encounters/free-strike:';
/** sha256(PREFIX + item.system.id) : le contenu des actions est sous licence. */
const GRANTERS: ReadonlySet<string> = new Set([
    // La réaction, écrite par le système puis par les manuels
    'c91abf82510850a121494812ecb1f68ea588aeaf150889039f354de5881bf7e9',
    '1b050ef74f526ed78ee6e05f1f10d9ba6fe74efcbe269ee092ac0dc7ceb115d4',
]);
/** Frappes hors arme : à mains nues (système et manuels) et l'action de frappe générique. */
const STRIKES: ReadonlySet<string> = new Set([
    '5b8053aa9e1c384c28096e12db51286b958dbdbf498191f1ea895b7b1402dec0',
    'e9d285fcf36c1f8a1b2037970e13b1213a8676870bde90ed5edb37f060c4c292',
    '32361b4b3b646ecea5d1ba5c498bc086e8925945d2cbf7f435933f90d2150cc5',
    'ba3cadc556bbc6f9ff0d399602ea093d0e617991a1d9ccc4a603a4a5c4cd5c49',
]);

interface Item {
    system: { id?: string; description?: { value?: string | null } | null };
    /** Frappe créée par le système pour une arme ; son parent est l'arme. */
    isStrikeAction?: boolean;
    parent?: unknown;
    actor?: unknown;
}

/**
 * Attaque d'adversaire : son type n'est dit que par l'en-tête de sa description (« Attack +N; Reach … » ou
 * « Range … »). `undefined` : pas d'en-tête reconnu (action sans attaque, texte réécrit ou traduit).
 */
function statBlockAttack(item: Item): 'melee' | 'ranged' | undefined {
    const text = (item.system.description?.value ?? '').replace(/<[^>]*>|&nbsp;/g, ' ').trim();
    const header = /^Attack\b(.*?)(?:Targets?\b|Graze\b|Hit\b|$)/s.exec(text)?.[1];
    if (header === undefined) return undefined;
    if (/\breach\b/i.test(header)) return 'melee';
    return /\brange\b/i.test(header) ? 'ranged' : undefined;
}

const key = (item: Item) => (item.system.id ? sha256Hex(PREFIX + item.system.id) : '');

export function grantsFreeStrike(item: Item): boolean {
    return GRANTERS.has(key(item));
}

/**
 * Frappe de mêlée ou à mains nues. Un adversaire n'a pas d'arme : ses attaques à allonge en sont, préfixe `strike-` ou
 * non ; un `strike-` sans en-tête reconnu est admis.
 */
export function isFreeStrike(item: Item): boolean {
    if (STRIKES.has(key(item))) return true;
    const strike = item.isStrikeAction || (item.system.id ?? '').startsWith('strike-');
    const weapon = (item.parent as any)?.system?.attack?.type;
    if (strike && weapon) return weapon !== 'ranged';
    const attack = (item.actor as any)?.type === 'adversary' ? statBlockAttack(item) : undefined;
    return strike ? attack !== 'ranged' : attack === 'melee';
}

/** La frappe réservée pas encore prise. */
export function isPendingFreeStrike(group: ActionGroup): boolean {
    return group.filter === FREE_STRIKE_FILTER && group.remaining >= 1;
}
