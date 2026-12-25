import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { combatStarts, registerTurnWork, roundStarts, turnStarts } from '@module/turns';
import { stubWorld, type World } from './ces';

let world: World;
let journal: string[];
let combat: any;
beforeEach(() => {
    world = stubWorld();
    journal = [];
    const note = (text: string) => vi.fn(async () => void journal.push(text));
    const combattant = (id: string, statuses: string[], extra: any = {}) => ({
        id,
        actor: { uuid: `Actor.${id}`, statuses: new Set(statuses) },
        turnSpeed: 'fast',
        setTurnSpeed: note(`lent ${id}`),
        actionsWritten: note(`attend ${id}`),
        onTurnStart: note(`remise ${id}`),
        clearReservedActionGroups: note(`réserves ${id}`),
        dropFreeStrike: note(`frappe ${id}`),
        ...extra,
    });
    const combatants = [combattant('a', ['surprised'], { linkedCombatantIds: ['b'] }), combattant('b', [])];
    combat = {
        id: 'combat',
        combatants: Object.assign(combatants, { get: (id: string) => combatants.find((c) => c.id === id) }),
        resetAllCombatantActions: note('remise de tous'),
    };
    world.combats = [combat];
});
afterEach(() => vi.unstubAllGlobals());

const event = (extra: any = {}): any => ({ combat: 'combat', round: 2, combatant: null, ...extra });

describe('travail à chaque étape de tour', () => {
    it('s’inscrit au début de rencontre, de round et de tour', () => {
        registerTurnWork(world.ces as never);
        expect(world.ces.turns.on.mock.calls.map(([step]: any) => step)).toEqual(['combatStart', 'roundStart', 'turnStart']);
    });

    it.each(['turnStart', 'roundStart', 'onlyManual'])('début de rencontre (%s) : tour lent, puis remise de tous', async (when) => {
        world.settings.refreshCombatantActionsWhen = when;
        await combatStarts(event({ round: 1 }));
        expect(journal).toEqual(['lent a', 'remise de tous']);
    });

    it('début de round : tour lent ; remise de tous seulement avec ce réglage', async () => {
        await roundStarts(event());
        expect(journal).toEqual(['lent a']);
        world.settings.refreshCombatantActionsWhen = 'roundStart';
        await roundStarts(event());
        expect(journal.at(-1)).toBe('remise de tous');
    });

    it('premier round : déjà fait au début de la rencontre', async () => {
        world.settings.refreshCombatantActionsWhen = 'roundStart';
        await roundStarts(event({ round: 1 }));
        expect(journal).toEqual([]);
    });

    it('début de tour : écritures en cours attendues, remise, frappe de l’autre tour perdue', async () => {
        await turnStarts(event({ combatant: 'a' }));
        expect(journal).toEqual(['attend a', 'remise a', 'frappe b']);
    });

    it.each(['roundStart', 'onlyManual'])('début de tour (%s) : seules les réserves partent', async (when) => {
        world.settings.refreshCombatantActionsWhen = when;
        await turnStarts(event({ combatant: 'b' }));
        expect(journal).toEqual(['attend b', 'réserves b']);
    });

    it('rencontre ou combattant disparus : rien', async () => {
        await turnStarts(event({ combatant: 'parti' }));
        await combatStarts(event({ combat: 'supprimée' }));
        expect(journal).toEqual([]);
    });
});
