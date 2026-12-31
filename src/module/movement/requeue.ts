// Options d'un déplacement refusé puis relancé par le module (action Move prise, ou déplacement laissé libre).
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import { MODULE_ID } from '../constants';

/** Marque, dans les options du déplacement, de celui que le module laisse passer sans le compter. */
const FREE_MOVE = 'freeMove';

/** Le module a relancé ce déplacement sans le compter : il n'est ni débité, ni relancé encore. */
export function isFreeMove(options: object | undefined): boolean {
    return (options as any)?.[MODULE_ID]?.[FREE_MOVE] === true;
}

type MovedData = Omit<TokenDocument.MovementData, 'user' | 'state'>;

/**
 * Les options d'origine d'abord, ce que le module fixe ensuite : Foundry 14 laisse `constrainOptions` parmi les options
 * d'origine, et elles ne doivent pas l'emporter.
 * `free` : relance sans compter le coût, reconnue par `isFreeMove` même si Foundry perd `ignoreCost`.
 */
export function moveAgainOptions(movement: MovedData, { free }: { free: boolean }): TokenDocument.MoveOptions {
    const { method, autoRotate, showRuler, constrainOptions, updateOptions } = movement;
    return {
        ...updateOptions,
        method,
        autoRotate,
        showRuler,
        constrainOptions: free ? { ...constrainOptions, ignoreCost: true } : constrainOptions,
        ...(free && { [MODULE_ID]: { [FREE_MOVE]: true } }),
    } as TokenDocument.MoveOptions;
}
