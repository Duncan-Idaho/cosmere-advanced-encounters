// Tour rapide et actions qu'un état interdit, d'après le socle. Philosophie permissive : on prévient ; on ne bloque que si
// le MJ a réglé « check action usability » à « block ».
import { MODULE_ID } from '@module/constants';
import { ces } from '@module/enhanced-system';
import { causeName, causeOf, conditionsApply } from '@module/conditions';
import { CheckActionUsabilityOptions, getModuleSetting, SETTINGS } from '@module/settings';

const SLOW = 'slow';
const FAST = 'fast';

const usability = () => getModuleSetting<string>(SETTINGS.CHECK_ACTION_USABILITY);

/** Vrai si le réglage du MJ refuse (et non seulement avertit). */
export const blocksOnWarning = () => usability() === CheckActionUsabilityOptions.block;

/** Ce qui interdit le tour rapide à cet acteur (nom de l'état) ; `undefined` s'il est permis ou si les états ne comptent pas. */
export function fastTurnForbidden(actor: any): string | undefined {
    if (!actor || !conditionsApply()) return undefined;
    const { fastTurn, modifiers } = ces().data(actor).actions;
    return fastTurn ? undefined : causeName(causeOf(modifiers, (data) => data.fastTurn === false));
}

/** Le tour rapide de ce boss est perdu : son état l'interdit (il ne garde que le tour lent). */
export function fastTurnLost(combatant: any): string | undefined {
    return combatant.isBoss && combatant.turnSpeed === FAST ? fastTurnForbidden(combatant.actor) : undefined;
}

/** Choix ou début d'un tour rapide : avertit (toujours) ; `false` si le réglage refuse. */
export function allowFastTurn(combatant: any): boolean {
    const reason = fastTurnForbidden(combatant.actor);
    if (reason === undefined) return true;
    ui.notifications?.warn((game as any).i18n.format(`${MODULE_ID}.warning.fastTurn`, { actor: combatant.actor.name, reason }));
    return !blocksOnWarning();
}

/** Rapide, sans état permis, pas encore joué : à passer en tour lent. Un boss garde ses deux lignes (la rapide est marquée). */
const mustSlowDown = (combatant: any): boolean =>
    !combatant.isBoss &&
    !combatant.activated &&
    // Le tour en cours est joué, même si le combattant n'a pas été activé par son bouton
    !(combatant.parent?.combatant && combatant.parent.combatant.id === combatant.id) &&
    combatant.turnSpeed !== SLOW &&
    fastTurnForbidden(combatant.actor) !== undefined;

/** Ceux qui n'ont pas encore joué et qu'un état prive de tour rapide passent en tour lent. */
export async function slowDownBeforeTurn(combatants: Iterable<any>): Promise<void> {
    for (const combatant of combatants) {
        if (mustSlowDown(combatant)) await combatant.setTurnSpeed(SLOW);
    }
}

/**
 * Avant d'utiliser une action : vrai si les états la permettent ; avertit, et refuse seulement si le réglage le demande.
 * Le socle passe d'abord : ce qu'il refuse lui-même (`refuseForbidden`, exigences de l'action) n'arrive pas ici, et n'est
 * donc annoncé qu'une fois.
 */
export function checkForbiddenAction(actor: any, item: any): boolean {
    const setting = usability();
    if (!conditionsApply() || setting === CheckActionUsabilityOptions.none) return true;
    const { allowed, by } = ces().usable(actor, item);
    if (allowed) return true;
    ui.notifications?.warn(
        (game as any).i18n.format(`${MODULE_ID}.warning.forbiddenAction`, { actor: actor.name, actionName: item.name, reason: causeName(by ?? undefined) }),
    );
    return setting !== CheckActionUsabilityOptions.block;
}
