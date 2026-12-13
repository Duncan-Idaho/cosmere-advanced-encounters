import { describe, expect, it, vi } from 'vitest';
import { isInitiativeEntry, menuEntry } from '@module/applications/combat/context-menu';

describe('entrée du menu contextuel, lisible en V13 et en V14', () => {
    const li = { dataset: { combatantId: 'abc' } } as unknown as HTMLElement;

    it('porte les deux noms du libellé', () => {
        const entry = menuEntry('COSMERE.Combat.ToggleTurn', '', () => undefined);
        expect(entry).toMatchObject({ name: 'COSMERE.Combat.ToggleTurn', label: 'COSMERE.Combat.ToggleTurn', icon: '' });
    });

    it('callback (V13) et onClick (V14) reçoivent la ligne, malgré leurs signatures différentes', () => {
        const action = vi.fn();
        const entry = menuEntry('x', '', action);
        entry.callback(li);
        entry.onClick({} as Event, li);
        expect(action.mock.calls).toEqual([[li], [li]]);
    });
});

describe("entrées d'initiative du cœur, retirées du menu", () => {
    it('V13 : par `name`', () => {
        expect(isInitiativeEntry({ name: 'COMBAT.CombatantReroll' })).toBe(true);
        expect(isInitiativeEntry({ name: 'COMBAT.CombatantClear' })).toBe(true);
        expect(isInitiativeEntry({ name: 'COMBAT.CombatantRemove' })).toBe(false);
        expect(isInitiativeEntry({ name: 'COMBAT.CombatantClearMovementHistory' })).toBe(false);
    });

    it('V14 : par `label`', () => {
        expect(isInitiativeEntry({ label: 'COMBATANT.ACTIONS.Reroll' })).toBe(true);
        expect(isInitiativeEntry({ label: 'COMBATANT.ACTIONS.Clear' })).toBe(true);
        expect(isInitiativeEntry({ label: 'COMBATANT.ACTIONS.Remove' })).toBe(false);
        expect(isInitiativeEntry({ label: 'COMBATANT.ACTIONS.ClearMovementHistory' })).toBe(false);
    });
});
