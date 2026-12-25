// Un état change en cours de rencontre : réaction prise ou rendue, déplacement restant réduit, tour lent d'office.
import type { StateChange } from '@src/declarations/cosmere-enhanced-system/types';
import { conditionsApply, definedActions, losses } from './conditions';
import type { AdvancedCosmereCombatant } from './documents/combatant';
import { getModuleSetting, RefreshCombatantActionsWhenOptions, SETTINGS } from './settings';
import { slowDownBeforeTurn } from './turn-states';

/** Les combattants de ce personnage, dans toutes les rencontres : un boss en a deux. */
const combatantsOf = (actorUuid: string): AdvancedCosmereCombatant[] =>
    [...game.combats!].flatMap((combat) => [...combat.combatants] as AdvancedCosmereCombatant[]).filter((c) => c.actor?.uuid === actorUuid);

/**
 * L'état finit avec le tour du personnage : la réaction qu'il a prise ne revient qu'au tour suivant. C'est la règle de
 * Surprised, le Surprised d'une blessure mis en sommeil, ou une durée qui finit avec un tour du porteur.
 */
export function endsWithTurn({ reason, change, before }: StateChange, ownCombatants: (string | null)[]): boolean {
    if (reason.rule === 'surprised.turnEnd') return true;
    if (reason.rule === 'injury.state') return change === 'suspended';
    if (reason.rule !== 'duration' || before?.duration.expiry !== 'turnEnd') return false;
    return before.start.combatant === null || ownCombatants.includes(before.start.combatant);
}

/**
 * Un seul client écrit ce qu'un changement d'état fait au décompte, bien que l'annonce du socle arrive chez tous : le MJ
 * actif ; sans lui, l'auteur du changement, sur les combattants qu'il possède.
 */
const writes = (user: string, combatant: AdvancedCosmereCombatant): boolean =>
    game.users!.activeGM ? game.user!.isActiveGM : user === game.user!.id && combatant.isOwner;

/** Un état arrive ou s'en va en cours de rencontre, quelle que soit la voie du changement. */
export async function onStateChange(change: StateChange): Promise<void> {
    if (!conditionsApply()) return;
    const combatants = combatantsOf(change.actor).filter((combatant) => writes(change.user, combatant));
    if (!combatants.length) return;
    // L'effet d'un objet est annoncé avant que Foundry ne prépare de nouveau le personnage : sa donnée suit aussitôt.
    await Promise.resolve();
    const takesReaction = definedActions(change.status).some(({ reactionsLost }) => !!reactionsLost);

    if (change.change === 'applied' || change.change === 'resumed') {
        // Un effet désactivé porte l'état sans agir
        if (!change.after?.active) return;
        await Promise.all([
            ...(takesReaction ? combatants.map((combatant) => combatant.loseReactions()) : []),
            ...combatants.map((combatant) => combatant.applyConditionsToMovement()),
            slowDownBeforeTurn(combatants),
        ]);
        return;
    }
    if (!takesReaction || (change.change !== 'removed' && change.change !== 'suspended') || !change.before?.active) return;
    if (endsWithTurn(change, combatants.map(({ id }) => id))) {
        // Un boss dont l'autre tour a déjà commencé quand la règle, en manuel, est appliquée : pas pénalisé deux fois
        if (getModuleSetting(SETTINGS.REFRESH_COMBATANT_ACTIONS_WHEN) !== RefreshCombatantActionsWhenOptions.turnStart) return;
        await Promise.all(combatants.filter((c) => c.parent?.combatant?.id === c.id).map((c) => c.recountConditions()));
        return;
    }
    // Un autre état la prend encore
    if (losses(combatants[0].actor).reactions.count) return;
    await Promise.all(combatants.map((combatant) => combatant.returnConditionReactions()));
}
