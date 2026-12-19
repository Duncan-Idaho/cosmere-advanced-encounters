import { describe, expect, it } from 'vitest';
import { ActionContext, ActionRules } from '@module/action-rules/engine';
import { TriggerChains } from '@module/action-rules/chains';
import { TRIGGERED_PAID } from '@module/action-rules/triggered-paid-list';
import { sha256Hex } from '@module/movement/sha256';

function contexte(type: string | null, value: number | null, triggered: boolean): ActionContext {
    return { item: { system: { id: 'essai', activation: { cost: { type, value } } } }, actor: {}, combatant: { id: 'c1' }, triggered };
}

const PAYANTE = 'essai-payante';
const chaines = () => new TriggerChains(new Set([sha256Hex(`cosmere-advanced-encounters/triggered-paid:${PAYANTE}`)]));
const objet = (uuid: string, id = uuid) => ({ uuid, system: { id } });

describe("coût d'une action déclenchée", () => {
    it.each([
        ['act', 1],
        ['act', 2],
        ['rea', null],
        ['fre', null],
        ['spe', null],
    ])('%s %s : 0, sous son type', (type, value) => {
        expect(new ActionRules().costOf(contexte(type, value, true))).toEqual({ type, value: 0 });
    });

    it('non déclenchée ou exception : le coût de l’objet', () => {
        expect(new ActionRules().costOf(contexte('act', 2, false))).toEqual({ type: 'act', value: 2 });
        expect(new ActionRules().costOf(contexte('act', 2, true), true)).toEqual({ type: 'act', value: 2 });
    });

    it('les modules voient `triggered` et peuvent encore changer le coût', () => {
        const regles = new ActionRules();
        regles.registerCost('a', ({ triggered, cost }) => (triggered ? { value: cost.value! + 1 } : undefined));
        expect(regles.costOf(contexte('act', 2, true))).toEqual({ type: 'act', value: 1 });
        expect(regles.costOf(contexte('act', 2, false))).toEqual({ type: 'act', value: 2 });
    });

    it('les coûts du contrôle reviennent au décompte du même usage, sans mélange avec un usage déclenché', () => {
        const regles = new ActionRules();
        const item = { system: { id: 'x', activation: { cost: { type: 'act', value: 1 } } } };
        const combatant = { id: 'c' };
        const manuel = regles.startUsage(item);
        const declenche = regles.startUsage(item, 'eti');
        expect(regles.takeUsage(item)).toBe(manuel);
        expect(regles.takeUsage(item, 'eti')).toBe(declenche);
        expect(declenche.for({ item, actor: {}, combatant, triggered: true }).value).toBe(0);
    });
});

describe('chaînes de déclenchements', () => {
    it('première action ordinaire : la suite ne coûte rien', () => {
        const c = chaines();
        const id = c.start(objet('a'));
        expect(c.get(id)!.paid).toBe(false);
    });

    it('première action de la liste : la suite garde son coût', () => {
        const c = chaines();
        expect(c.get(c.start(objet('a', PAYANTE)))!.paid).toBe(true);
    });

    it('un même objet n’est inscrit qu’une fois par chaîne, première comprise', () => {
        const c = chaines();
        const id = c.start(objet('a'));
        const chaine = c.get(id)!;
        expect(chaine.record('a')).toBe(false);
        expect(chaine.record('b')).toBe(true);
        expect(chaine.record('b')).toBe(false);
    });

    it('deux usages du même objet font deux chaînes', () => {
        const c = chaines();
        const un = c.start(objet('a'));
        const deux = c.start(objet('a'));
        expect(un).not.toBe(deux);
        expect(c.get(un)!.record('b')).toBe(true);
        expect(c.get(deux)!.record('b')).toBe(true);
    });

    it('les vieilles chaînes sont oubliées', () => {
        const c = chaines();
        const premiere = c.start(objet('a'));
        for (let i = 0; i < 200; i++) c.start(objet('a'));
        expect(c.get(premiere)).toBeUndefined();
    });
});

describe('liste des exceptions', () => {
    it('quatre empreintes', () => {
        expect(TRIGGERED_PAID.size).toBe(4);
        for (const cle of TRIGGERED_PAID) expect(cle).toMatch(/^[0-9a-f]{64}$/);
    });
});
