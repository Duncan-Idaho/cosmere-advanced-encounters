import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ActionContext, ActionRules, chooseGroup } from '@module/action-rules/engine';
import { ActionGroup, indexOfUsedAction, UsedAction } from '@module/documents/used-action';

const combattant = { id: 'c1' };
function contexte(type: string | null = 'act', value: number | null = 2, combatant: any = combattant): ActionContext {
    return { item: { system: { id: 'essai', activation: { cost: { type, value } } } }, actor: {}, combatant, triggered: false };
}

let erreurs: any;
beforeEach(() => {
    erreurs = vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
    erreurs.mockRestore();
});

describe('coût effectif', () => {
    it.each([
        ['act', 2, { type: 'act', value: 2 }],
        ['act', null, { type: 'act', value: null }],
        ['rea', null, { type: 'rea', value: 1 }],
        ['fre', null, { type: 'fre', value: null }],
        [null, null, { type: null, value: null }],
    ])("sans module enregistré : celui de l'objet (%s, %s)", (type, value, attendu) => {
        expect(new ActionRules().costOf(contexte(type, value))).toEqual(attendu);
    });

    it('un modificateur change la valeur, ou le type et la valeur', () => {
        const regles = new ActionRules();
        regles.registerCost('a', () => ({ value: 0 }));
        expect(regles.costOf(contexte())).toEqual({ type: 'act', value: 0 });
        regles.registerCost('a', () => ({ type: 'rea', value: 1 }));
        expect(regles.costOf(contexte())).toEqual({ type: 'rea', value: 1 });
        regles.registerCost('a', () => undefined);
        expect(regles.costOf(contexte())).toEqual({ type: 'act', value: 2 });
    });

    it('plusieurs modificateurs : chacun reçoit le coût du précédent', () => {
        const regles = new ActionRules();
        regles.registerCost('a', ({ cost }) => ({ value: cost.value! - 1 }));
        regles.registerCost('b', ({ cost }) => ({ value: cost.value! - 1 }));
        expect(regles.costOf(contexte())).toEqual({ type: 'act', value: 0 });
    });

    it('un modificateur en erreur ou un coût invalide est ignoré et signalé', () => {
        const regles = new ActionRules();
        regles.registerCost('erreur', () => {
            throw new Error('panne');
        });
        regles.registerCost('negatif', () => ({ value: -1 }));
        regles.registerCost('type', () => ({ type: 'autre' }));
        regles.registerCost('fige', ({ cost }) => {
            (cost as any).value = 0;
        });
        expect(regles.costOf(contexte())).toEqual({ type: 'act', value: 2 });
        expect(erreurs).toHaveBeenCalledTimes(4);
    });

    it('le décompte reprend le coût du contrôle, par combattant', () => {
        const regles = new ActionRules();
        let valeur = 0;
        regles.registerCost('a', () => ({ value: valeur }));
        const ctx = contexte();
        expect(regles.startUsage(ctx.item).for(ctx).value).toBe(0);
        valeur = 1;
        const decompte = regles.takeUsage(ctx.item);
        expect(decompte.for(ctx).value).toBe(0);
        expect(decompte.for({ ...ctx, combatant: { id: 'c2' } }).value).toBe(1);
        // L'usage est pris : le suivant se recalcule.
        expect(regles.takeUsage(ctx.item).for(ctx).value).toBe(1);
    });
});

describe('filtres', () => {
    it("reçoit l'objet utilisé ; inconnu ou en erreur, il reste fermé", () => {
        const regles = new ActionRules();
        const ctx = contexte();
        const filtre = vi.fn(() => true);
        regles.registerFilter('ouvert', filtre);
        regles.registerFilter('panne', () => {
            throw new Error('panne');
        });
        expect(regles.matches('ouvert', ctx)).toBe(true);
        expect(filtre).toHaveBeenCalledWith(ctx);
        expect(regles.matches('panne', ctx)).toBe(false);
        expect(regles.matches('inconnu', ctx)).toBe(false);
    });

    it('refuse un enregistrement invalide', () => {
        const regles = new ActionRules();
        expect(() => regles.registerFilter('', () => true)).toThrow();
        expect(() => regles.registerCost('a', undefined as any)).toThrow();
    });
});

describe('choix du groupe', () => {
    const base = new ActionGroup(3, 'base');
    const reserve = new ActionGroup(1, 'reserve', undefined, 'f');

    it("le groupe réservé d'abord, si l'action convient et qu'il suffit", () => {
        expect(chooseGroup([base, reserve], 1, () => true)).toBe(reserve);
        expect(chooseGroup([base, reserve], 1, () => false)).toBe(base);
        expect(chooseGroup([base, reserve], 2, () => true)).toBe(base);
        expect(chooseGroup([base, reserve], 4, () => true)).toBeUndefined();
    });
});

describe('ActionGroup', () => {
    it('garde son filtre et ses actions restantes par les drapeaux', () => {
        const groupes = [new ActionGroup(3, 'base'), new ActionGroup(2, 'reserve', 1, 'f')];
        const donnees = JSON.parse(JSON.stringify(ActionGroup.SerializeArray(groupes)));
        expect(donnees).toStrictEqual([
            { max: 3, remaining: 3, used: 0, name: 'base' },
            { max: 2, remaining: 1, used: 1, name: 'reserve', filter: 'f' },
        ]);
        expect(ActionGroup.DeserializeArray(donnees)).toEqual(groupes);
    });

    it('relit un groupe enregistré avant les filtres', () => {
        const [groupe] = ActionGroup.DeserializeArray([{ max: 3, remaining: 1, used: 2, name: 'base' }]);
        expect(groupe).toMatchObject({ max: 3, remaining: 1, used: 2, name: 'base', filter: undefined });
    });

    it('compte au-delà de trois actions', () => {
        const groupe = new ActionGroup(5, 'reserve', undefined, 'f');
        groupe.useAction(new UsedAction(1, 'essai'));
        expect(groupe.remaining).toBe(4);
        groupe.useAction(new UsedAction(3, 'essai'));
        expect(groupe.remaining).toBe(1);
    });
});

describe('action décomptée à rendre', () => {
    it('celle du même groupe, sinon la première du même nom et du même coût', () => {
        const prises = [new UsedAction(1, 'essai', 'reserve'), new UsedAction(1, 'essai', 'base')];
        expect(indexOfUsedAction(prises, new UsedAction(1, 'essai', 'base'))).toBe(1);
        expect(indexOfUsedAction(prises, new UsedAction(1, 'essai', 'autre'))).toBe(0);
        expect(indexOfUsedAction(prises, new UsedAction(0, 'essai', 'base'))).toBe(-1);
    });
});
