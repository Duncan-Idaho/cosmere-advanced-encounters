// Surprised et Unconscious : pas de tour rapide, tour lent d'office quand l'état arrive avant le tour ; Unconscious
// n'agit pas, sauf deux actions (relevées par empreinte : le contenu des actions est sous licence).
// Philosophie permissive : on prévient ; on ne bloque que si le MJ a réglé « check action usability » à « block ».
import { MODULE_ID } from '@module/constants';
import { sha256Hex } from '@module/movement/sha256';
import { CheckActionUsabilityOptions, getModuleSetting, SETTINGS } from '@module/settings';

/** Les états qui interdisent le tour rapide, le premier trouvé donnant la raison affichée. */
export const NO_FAST_TURN_STATUSES = ['unconscious', 'surprised'] as const;
export type NoFastTurnStatus = (typeof NO_FAST_TURN_STATUSES)[number];

const UNCONSCIOUS = 'unconscious';
const SLOW = 'slow';
const FAST = 'fast';

const PREFIXE_EMPREINTE = 'cosmere-advanced-encounters/unconscious:';
/** Empreintes des actions qu'un personnage Unconscious peut encore faire : sha256(préfixe + `item.system.id`). */
export const UNCONSCIOUS_ALLOWED = new Set([
    '5eb985afd04fa71b9dd53efbea01451eb34b3e1df1f4b14b5effecbe6e372912',
    '0e86b81676ecf4ab89282444e499070414a560fd9cafe5310e017ca07c43abe2',
]);

const applies = () => !!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS);
const usability = () => getModuleSetting<string>(SETTINGS.CHECK_ACTION_USABILITY);

/** Vrai si le réglage du MJ refuse (et non seulement avertit). */
export const blocksOnWarning = () => usability() === CheckActionUsabilityOptions.block;

/** Pourquoi cet acteur ne peut pas prendre de tour rapide ; `undefined` s'il le peut ou si les états ne comptent pas. */
export function fastTurnForbidden(actor: any): NoFastTurnStatus | undefined {
    if (!applies() || !actor?.statuses) return undefined;
    return NO_FAST_TURN_STATUSES.find((status) => actor.statuses.has(status));
}

/** Le tour rapide de ce boss est perdu : son état l'interdit (il ne garde que le tour lent). */
export function fastTurnLost(combatant: any): NoFastTurnStatus | undefined {
    return combatant.isBoss && combatant.turnSpeed === FAST ? fastTurnForbidden(combatant.actor) : undefined;
}

/** Choix ou début d'un tour rapide : avertit (toujours, comme avant) ; `false` si le réglage refuse. */
export function allowFastTurn(combatant: any): boolean {
    const reason = fastTurnForbidden(combatant.actor);
    if (!reason) return true;
    ui.notifications?.warn(
        (game as any).i18n.format(`${MODULE_ID}.warning.${reason}FastTurn`, { actor: combatant.actor.name }),
    );
    return !blocksOnWarning();
}

/** Rapide, sans état permis, pas encore joué : à passer en tour lent. Un boss garde ses deux lignes (la rapide est marquée). */
const mustSlowDown = (combatant: any): boolean =>
    !combatant.isBoss &&
    !combatant.activated &&
    // Le tour en cours est joué, même si le combattant n'a pas été activé par son bouton
    !(combatant.parent?.combatant && combatant.parent.combatant.id === combatant.id) &&
    combatant.turnSpeed !== SLOW &&
    !!fastTurnForbidden(combatant.actor);

/**
 * Un état qui interdit le tour rapide vient d'arriver sur l'acteur : ses combattants qui n'ont pas encore joué passent
 * en tour lent. Rien ne change pour qui a déjà joué (ou joue).
 */
export async function slowDownBeforeTurn(actor: any): Promise<void> {
    for (const combat of (game as any).combats ?? []) {
        for (const combatant of combat.combatants) {
            if (combatant.actor === actor && mustSlowDown(combatant)) await combatant.setTurnSpeed(SLOW);
        }
    }
}

/** Début du round (ou de la rencontre) : personne n'a joué ; ceux qui ont encore l'état passent en tour lent. */
export async function slowDownCombat(combat: any): Promise<void> {
    for (const combatant of combat.combatants) {
        if (mustSlowDown(combatant)) await combatant.setTurnSpeed(SLOW);
    }
}

/** Actions permises à un personnage Unconscious. */
export function allowedWhileUnconscious(item: any): boolean {
    const id = item?.system?.id;
    return typeof id === 'string' && UNCONSCIOUS_ALLOWED.has(sha256Hex(PREFIXE_EMPREINTE + id));
}

/**
 * L'état qui interdit cette action à cet acteur ; `null` si aucun, ou si les états ne comptent pas. N'avertit pas, et ne
 * dépend pas du réglage « check action usability », qui dit seulement ce que l'interdit provoque.
 */
export function getForbiddingStatus(actor: any, item: any): string | null {
    if (!applies() || !actor?.statuses?.has(UNCONSCIOUS)) return null;
    return allowedWhileUnconscious(item) ? null : UNCONSCIOUS;
}

/** Avant d'utiliser une action : vrai si elle peut partir ; avertit, et refuse seulement si le réglage le demande. */
export function checkUnconsciousAction(actor: any, item: any): boolean {
    if (getForbiddingStatus(actor, item) === null) return true;
    const setting = usability();
    if (setting === CheckActionUsabilityOptions.none) return true;
    ui.notifications?.warn(
        (game as any).i18n.format(`${MODULE_ID}.warning.unconsciousAction`, {
            actor: actor.name,
            actionName: item.name,
        }),
    );
    return setting !== CheckActionUsabilityOptions.block;
}
