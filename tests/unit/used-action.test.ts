import { describe, expect, it } from 'vitest';
import { UsedAction } from '@module/documents/used-action';

describe('UsedAction', () => {
    it('survit à un aller-retour par les drapeaux', () => {
        const actions = [new UsedAction(2, 'essai', 'groupe'), UsedAction.fromState(1, 'état')];

        const copie = UsedAction.DeserializeArray(UsedAction.SerializeArray(actions));

        expect(copie).toEqual(actions);
    });
});
