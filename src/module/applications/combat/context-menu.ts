/**
 * Entrées du menu contextuel du tracker, communes à Foundry V13 et V14 : la V13 lit `name` et
 * `callback(target)`, la V14 `label` et `onClick(event, target)`. Les clés en double évitent tout branchement
 * sur la génération.
 */
export function menuEntry(label: string, icon: string, action: (target: HTMLElement) => void) {
    return {
        name: label,
        label,
        icon,
        callback: (target: HTMLElement) => action(target),
        onClick: (_event: Event, target: HTMLElement) => action(target),
    };
}

/** Entrées d'initiative du cœur, sans objet en Cosmere : clé sous `name` en V13, sous `label` en V14. */
const INITIATIVE_ENTRIES = new Set([
    'COMBAT.CombatantReroll',
    'COMBAT.CombatantClear',
    'COMBATANT.ACTIONS.Reroll',
    'COMBATANT.ACTIONS.Clear',
]);

export function isInitiativeEntry(entry: { name?: string; label?: string }): boolean {
    return INITIATIVE_ENTRIES.has(entry.label ?? entry.name ?? '');
}
