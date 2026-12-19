import { describe, expect, it } from 'vitest';
import { chooseGroup } from '@module/action-rules/engine';
import { withReservedGroup } from '@module/applications/combat/extra-actions';
import { ActionGroup, UsedAction } from '@module/documents/used-action';

describe('actions en plus', () => {
    const groups = [new ActionGroup(3, 'base'), new ActionGroup(1, 'réserve', 0, 'f')];

    it('reconnaît l’action prise dans un groupe réservé', () => {
        const shown = withReservedGroup([new UsedAction(1, 'a', 'base'), new UsedAction(1, 'b', 'réserve')], groups);

        expect(shown.map((a) => a.reservedGroup)).toEqual([undefined, 'réserve']);
    });

    it('garde par les drapeaux la marque d’une action comprise dans une autre', () => {
        const action = new UsedAction(0, 'essai');
        action.included = true;

        const [copie] = UsedAction.DeserializeArray(UsedAction.SerializeArray([action]));

        expect(copie.included).toBe(true);
    });

    it('relit une action enregistrée avant cette marque', () => {
        const donnees = [{ cost: 0, name: 'essai', actionGroupUsedFromName: 'base' }];

        const actions = UsedAction.DeserializeArray(donnees);

        expect(actions[0].included).toBeUndefined();
        expect(UsedAction.SerializeArray(actions)).toStrictEqual(donnees);
    });

    it('un coût nul ne va pas à la réserve', () => {
        const [base, reserve] = [new ActionGroup(3, 'base'), new ActionGroup(1, 'réserve', undefined, 'f')];

        expect(chooseGroup([base, reserve], 0, () => true)).toBe(base);
    });
});
