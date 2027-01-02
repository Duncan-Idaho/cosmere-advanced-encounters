import { describe, expect, it } from 'vitest';
import { isFreeMove, moveAgainOptions, wholeCost, wholePath } from '@module/movement/requeue';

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

/** Un déplacement découpé : le tronçon fait, la suite, et leurs coûts. */
const split = (passed: object[], pending: object[], costs: [number, number] = [0, 0]) =>
    ({
        passed: { waypoints: passed, cost: costs[0] },
        pending: { waypoints: pending, cost: costs[1] },
    }) as unknown as Parameters<typeof wholePath>[0];

describe('trajet d’un déplacement découpé par Foundry', () => {
    it('le tronçon fait, puis la suite, sans les étapes intermédiaires', () => {
        const step = { x: 600, intermediate: true };
        const border = { x: 699, checkpoint: true, explicit: false, intermediate: false };
        const end = { x: 900, checkpoint: true, explicit: true, intermediate: false };
        expect(wholePath(split([step, border], [{ x: 800, intermediate: true }, end]))).toEqual([border, end]);
    });

    it('sans découpage : le tronçon seul', () => {
        expect(wholePath(split([{ x: 900 }], []))).toEqual([{ x: 900 }]);
    });

    it('son coût est celui de tous les tronçons', () => {
        expect(wholeCost(split([{ x: 699 }], [{ x: 900 }], [10, 15]))).toBe(25);
    });
});
