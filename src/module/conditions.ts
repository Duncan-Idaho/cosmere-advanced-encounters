// Ce que les états changent au décompte des actions, lu dans la donnée que le socle publie sur le personnage. Aucune liste
// d'états ici : ce qu'un état fait est dit par le socle (`states.definitions`) et par ses effets.
import type { ActionsModifierData, Modifier, StateChange } from '@src/declarations/cosmere-enhanced-system/types';
import type { AdvancedCosmereCombatant } from './documents/combatant';
import { ces } from './enhanced-system';
import { getModuleSetting, RefreshCombatantActionsWhenOptions, SETTINGS } from './settings';
import { slowDownBeforeTurn } from './turn-states';

/** Le réglage du MJ : les états comptent-ils dans le décompte des actions et du déplacement ? */
export const conditionsApply = () => !!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS);

const definedActions = (status: string | undefined): ActionsModifierData[] =>
    (ces().states.definitions as Record<string, { changes: { actions?: ActionsModifierData[] } }>)[status ?? '']?.changes.actions ?? [];

/**
 * Le modificateur qui explique une valeur : celui dont l'état fait cela d'après sa définition, sinon un effet sans état
 * reconnu (écrit à la main).
 */
export function causeOf(modifiers: Modifier[], does: (data: ActionsModifierData) => boolean): Modifier | undefined {
    return modifiers.find(({ source }) => definedActions(source.status).some(does)) ?? modifiers.find(({ source }) => !source.status) ?? modifiers[0];
}

/** Le nom de l'état en cause, sinon celui de l'effet : affiché dans le tracker et dans les avertissements. */
export function causeName(cause: Modifier | undefined): string {
    const { status, label } = cause?.source ?? {};
    const condition = status && (CONFIG.statusEffects as { id: string; name?: string }[]).find(({ id }) => id === status);
    return condition && condition.name ? game.i18n!.localize(condition.name) : (label ?? '');
}

export interface Loss {
    count: number;
    /** Ce qui la cause. */
    name: string;
}

/** Actions et réactions que les états prennent à ce personnage ; aucune si le réglage est désactivé. */
export function losses(actor: any): { actions: Loss; reactions: Loss } {
    if (!actor || !conditionsApply()) return { actions: { count: 0, name: '' }, reactions: { count: 0, name: '' } };
    const { actionsLost, reactionsLost, modifiers } = ces().data(actor).actions;
    const loss = (count: number, field: 'actionsLost' | 'reactionsLost'): Loss => ({
        count,
        name: count ? causeName(causeOf(modifiers, (data) => data[field] === count)) : '',
    });
    return { actions: loss(actionsLost, 'actionsLost'), reactions: loss(reactionsLost, 'reactionsLost') };
}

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
 * Un état arrive ou s'en va en cours de rencontre (annonce du socle, chez tous) : le MJ actif seul écrit, une fois, quelle
 * que soit la voie du changement.
 */
export async function onStateChange(change: StateChange): Promise<void> {
    if (!game.user!.isActiveGM || !conditionsApply()) return;
    const combatants = combatantsOf(change.actor);
    if (!combatants.length) return;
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
