// Se relever de Prone depuis le suivi : état retiré, action gratuite notée, vitesse réduite de 5 jusqu'au début du
// prochain tour du combattant (pour un boss : de l'un de ses deux tours).
import { MODULE_ID } from '@module/constants';
import { UsedAction } from '@module/documents/used-action';
import { movementConditions } from '@module/movement/conditions';
import { getModuleSetting, SETTINGS } from '@module/settings';

const STATUS = 'prone';
export const STAND_UP_SPEED_PENALTY = 5;
/**
 * Drapeau du combattant : pieds retirés à sa vitesse. Il n'est pas dans `noPropagateKeys` : les combattants liés d'un
 * boss le reçoivent et le perdent ensemble.
 */
export const STAND_UP_PENALTY = 'standUpSpeedPenalty';

const applies = () => !!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS);

/** Caché quand un autre état interdit tout déplacement (Restrained, Immobilized, Unconscious). */
export function standUpAllowed(statuses: ReadonlySet<string> | undefined, { enabled, started }: { enabled: boolean; started: boolean }): boolean {
    const { noSpeed, immobile } = movementConditions(statuses);
    return enabled && started && !!statuses?.has(STATUS) && !noSpeed && !immobile;
}

/** Vrai si l'utilisateur de ce client peut relever ce combattant. */
export function canStandUp(combatant: any): boolean {
    return !!combatant.isOwner && standUpAllowed(combatant.actor?.statuses, { enabled: applies(), started: !!combatant.parent?.started });
}

/** Pieds à retirer à la vitesse de ce combattant. */
export function standUpPenalty(combatant: any): number {
    return applies() ? (combatant.getFlag(MODULE_ID, STAND_UP_PENALTY) ?? 0) : 0;
}

const pending = new Set<string>();

/** Relève le combattant ; résolue une fois tout écrit : `true`, ou `false` s'il n'a pas été relevé par cet appel. */
export async function standUp(combatant: any): Promise<boolean> {
    const actor = combatant.actor;
    // Deux clics avant le retrait de l'état ne notent qu'une action.
    if (!actor || !canStandUp(combatant) || pending.has(actor.uuid)) return false;
    pending.add(actor.uuid);
    try {
        await actor.toggleStatusEffect(STATUS, { active: false });
        if (actor.statuses.has(STATUS)) {
            // Prone porté par un effet à plusieurs états : le système ne le retire pas ainsi.
            ui.notifications?.warn(
                (game as any).i18n.format(`${MODULE_ID}.warning.cannotStandUp`, { actor: actor.name }),
            );
            return false;
        }
        await combatant.update(
            { flags: { [MODULE_ID]: { [STAND_UP_PENALTY]: STAND_UP_SPEED_PENALTY } } },
            { turnEvents: false },
        );
        await combatant.useFreeAction(new UsedAction(1, (game as any).i18n.localize(`${MODULE_ID}.stand_up`)));
        return true;
    } finally {
        pending.delete(actor.uuid);
    }
}

/** Le tour du combattant commence : la réduction finit, quel que soit le réglage de remise à zéro. */
export async function endStandUpPenalty(combatant: any): Promise<void> {
    if (!combatant.getFlag(MODULE_ID, STAND_UP_PENALTY)) return;
    await combatant.update({ flags: { [MODULE_ID]: { [STAND_UP_PENALTY]: 0 } } }, { turnEvents: false });
}
