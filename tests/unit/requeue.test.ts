import { describe, expect, it } from 'vitest';
import { isFreeMove, moveAgainOptions } from '@module/movement/requeue';

/** Un déplacement refusé, comme le hook le garde ; `updateOptions` : les options d'origine, celles de Foundry 14. */
const refused = (updateOptions: object) =>
    ({
        method: 'dragging',
        autoRotate: false,
        showRuler: true,
        constrainOptions: { ignoreWalls: true, ignoreCost: false },
        updateOptions,
    }) as unknown as Parameters<typeof moveAgainOptions>[0];

const ORIGIN = { constrainOptions: { ignoreWalls: false, ignoreCost: false }, method: 'api', terrainOptions: { a: 1 }, animate: true };

describe('relance d’un déplacement', () => {
    it('sans le compter : les options d’origine ne reprennent pas le coût', () => {
        expect(moveAgainOptions(refused(ORIGIN), { free: true })).toMatchObject({
            method: 'dragging',
            showRuler: true,
            constrainOptions: { ignoreWalls: true, ignoreCost: true },
            terrainOptions: { a: 1 },
            animate: true,
        });
    });

    it('sans le compter : reconnue à sa marque, même si Foundry perd les autres options', () => {
        const { constrainOptions, ...rest } = moveAgainOptions(refused(ORIGIN), { free: true });
        expect(constrainOptions).toBeDefined();
        expect(isFreeMove(rest)).toBe(true);
    });

    it('après l’action Move : comptée, sans marque', () => {
        const options = moveAgainOptions(refused(ORIGIN), { free: false });
        expect(options.constrainOptions).toEqual({ ignoreWalls: true, ignoreCost: false });
        expect(isFreeMove(options)).toBe(false);
    });

    it('un déplacement ordinaire n’a pas la marque', () => {
        expect(isFreeMove({})).toBe(false);
        expect(isFreeMove(undefined)).toBe(false);
    });
});
