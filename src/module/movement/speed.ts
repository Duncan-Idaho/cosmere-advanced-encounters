// La vitesse d'un personnage et ce que les états en font, lues dans la donnée du socle.
import type { Modifier, MovementMode, SpeedModifierData } from '@src/declarations/cosmere-enhanced-system/types';
import type { CosmereActor } from '@system/documents';
import { conditionsApply } from '../conditions';
import type { AdvancedCosmereCombatant } from '../documents/combatant';
import { ces } from '../enhanced-system';
import { MovementConditions, movementConditions, NO_CONDITIONS } from './conditions';
import { BudgetMode, effectiveSpeed, ModeSpeed } from './engine';

/** Vrai si l'état qui porte ce modificateur divise la vitesse, d'après la définition qu'en donne le socle. */
function halves({ source }: Modifier, mode: MovementMode): boolean {
    const definitions = ces().states.definitions as Record<string, { changes: { speed?: SpeedModifierData[] } }>;
    return !!definitions[source.status ?? '']?.changes.speed?.some(({ kind, modes }) => kind === 'half' && (modes?.includes(mode) ?? true));
}

/** Ce que les états de l'acteur font à ce mode de déplacement ; rien si le réglage est désactivé. */
export function actorMovementConditions(actor: CosmereActor, mode: BudgetMode): MovementConditions {
    return conditionsApply() ? movementConditions(ces().data(actor as never).speed, mode, halves) : NO_CONDITIONS;
}

/**
 * Vitesse d'avant les états, bonus d'effets compris, et ce que les états en font. Jamais la vitesse de la fiche : la règle
 * `speed.net` du socle a pu la réduire déjà.
 */
export function modeSpeed(actor: CosmereActor, mode: BudgetMode): ModeSpeed {
    const known = mode !== 'blink' && !!(actor.system as any).movement?.[mode]?.rate;
    return { feet: known ? ces().data(actor as never).speed[mode].system : null, conditions: actorMovementConditions(actor, mode) };
}

/** Vitesse de ce combattant dans ce mode, en pieds, après les états ; `null` s'il n'a pas de vitesse dans ce mode. */
export function getSpeed(combatant: AdvancedCosmereCombatant, mode: BudgetMode): number | null {
    return effectiveSpeed(modeSpeed(combatant.actor, mode));
}
