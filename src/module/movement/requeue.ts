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

type SplitMovement = Pick<MovedData, 'passed' | 'pending'>;

/**
 * Le trajet entier d'un déplacement : Foundry le coupe au premier point de passage (posé par l'utilisateur, ou ajouté au
 * bord d'une région à comportement), `passed` n'en a alors que le début. Sans les étapes intermédiaires, comme la reprise
 * de Foundry.
 */
export function wholePath({ passed, pending }: SplitMovement) {
    return [...passed.waypoints, ...pending.waypoints].filter((waypoint) => !waypoint.intermediate);
}

/** Coût du trajet entier : le budget doit le couvrir dès le premier tronçon. Chaque tronçon débite ensuite le sien. */
export function wholeCost({ passed, pending }: SplitMovement): number {
    return passed.cost + pending.cost;
}
