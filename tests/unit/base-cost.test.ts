// Coût de base d'un usage : celui du catalogue du socle quand il en donne un (gratuit tant que dure l'effet que l'action
// maintient), sinon celui de l'objet.
import { describe, expect, it } from 'vitest';
import { ActionContext, ActionRules, itemCost } from '@module/action-rules/engine';

const objet = (type: string | null = 'act', value: number | null = 1) => ({ system: { id: 'essai', activation: { cost: { type, value } } } });
const combatant = { id: 'c1' };
const contexte = (item: object, triggered = false): ActionContext => ({ item, actor: {}, combatant, triggered });

describe('coût de base', () => {
    it('le coût du catalogue passe avant celui de l’objet', () => {
        expect(itemCost(objet('act', 1), { type: 'fre' })).toEqual({ type: 'fre', value: undefined });
    });

    it.each([undefined, null])('sans coût au catalogue (%s) : celui de l’objet', (catalogue) => {
        expect(itemCost(objet('act', 2), catalogue)).toEqual({ type: 'act', value: 2 });
    });

    it('une réaction du catalogue en vaut une ; une action sans valeur en vaut une', () => {
        expect(itemCost(objet(), { type: 'rea', value: 3 })).toEqual({ type: 'rea', value: 1 });
        expect(itemCost(objet(), { type: 'act' })).toEqual({ type: 'act', value: 1 });
        expect(itemCost(objet(), { type: 'act', value: 2 })).toEqual({ type: 'act', value: 2 });
    });

    it('les règles s’appliquent ensuite : action déclenchée à 0, modificateurs des modules', () => {
        const regles = new ActionRules();
        expect(regles.costOf(contexte(objet(), true), false, { type: 'act', value: 2 })).toEqual({ type: 'act', value: 0 });
        regles.registerCost('a', ({ cost }) => ({ value: cost.value! + 1 }));
        expect(regles.costOf(contexte(objet()), undefined, { type: 'act', value: 2 })).toEqual({ type: 'act', value: 3 });
    });

    it('pris au contrôle, même si aucun combattant ne demande le coût avant le décompte', () => {
        const regles = new ActionRules();
        const item = objet('act', 1);
        regles.startUsage(item, '', undefined, { type: 'act', value: 1 });
        // Le socle a posé l'effet : le catalogue rend maintenant le coût du maintien
        const pris = regles.takeUsage(item, '', undefined, { type: 'fre' });
        expect(pris.for(contexte(item))).toEqual({ type: 'act', value: 1 });
    });

    it('sans coût de base donné, celui de l’objet au moment du contrôle', () => {
        const regles = new ActionRules();
        const item = objet('act', 1);
        regles.startUsage(item);
        item.system.activation.cost.value = 2;
        expect(regles.takeUsage(item).for(contexte(item)).value).toBe(1);
    });
});
