// Actions en plus dans le tracker. Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import type { ActionGroup, UsedAction } from '../../documents/used-action';

export type ShownUsedAction = Pick<UsedAction, 'cost' | 'name' | 'actionGroupUsedFromName' | 'included'> & {
    /** Nom du groupe réservé où l'action a été prise ; absent : action ordinaire. */
    reservedGroup?: string;
};

export function withReservedGroup(used: UsedAction[], groups: ActionGroup[]): ShownUsedAction[] {
    const reserved = new Set(groups.filter((group) => group.filter !== undefined).map((group) => group.name));
    return used.map(({ cost, name, actionGroupUsedFromName, included }) => ({
        cost,
        name,
        actionGroupUsedFromName,
        included,
        reservedGroup: reserved.has(actionGroupUsedFromName!) ? actionGroupUsedFromName : undefined,
    }));
}
