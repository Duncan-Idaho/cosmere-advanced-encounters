// Réaction sans objet (un test de compétence d'un autre module…) : lecture et décompte des réactions ordinaires.
import type { AdvancedCosmereCombatant } from '../documents/combatant';
import { UsedAction } from '../documents/used-action';
import { getModuleSetting, SETTINGS } from '../settings';

/** Groupes sans filtre : une réaction sans objet ne peut pas être prise dans une réserve. */
const ordinaryGroups = (combatant: AdvancedCosmereCombatant) =>
    combatant.reactionsAvailable.filter((group) => group.filter === undefined);

/** Réactions ordinaires restantes ; `null` tant que le décompte n'existe pas. */
export function getRemainingReactions(combatant: AdvancedCosmereCombatant): number | null {
    const groups = ordinaryGroups(combatant);
    if (groups.length === 0) return null;
    return groups.reduce((total, group) => total + group.remaining, 0);
}

/** Décompte une réaction ordinaire sous ce nom ; `false`, sans rien écrire, si c'est impossible. */
export async function useOrdinaryReaction(combatant: AdvancedCosmereCombatant, { name }: { name: string }): Promise<boolean> {
    if (typeof name !== 'string' || name === '') throw new Error('useReaction: name must be a non-empty string');
    if (!getModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT)) return false;
    await combatant.actionsWritten();
    const group = ordinaryGroups(combatant).find((g) => g.remaining >= 1);
    if (!group) return false;
    try {
        await combatant.useReaction(new UsedAction(1, name), group.name);
    } catch (error) {
        // Écriture refusée (droits) : l'état local est en avance sur les données enregistrées.
        await combatant.pullActionsFromFlags();
        throw error;
    }
    return true;
}
