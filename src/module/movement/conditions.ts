// Effet des états sur le déplacement (Slowed, Prone, Restrained, Immobilized, Unconscious).
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import type { BudgetMode, MovementBudget } from './engine';

export interface MovementConditions {
    /** Slowed ou Prone : vitesse divisée par deux, une seule fois. */
    halved: boolean;
    /** Restrained : aucun déplacement calculé sur la vitesse. */
    noSpeed: boolean;
    /** Immobilized ou Unconscious : aucun déplacement. */
    immobile: boolean;
}

export const NO_CONDITIONS: MovementConditions = { halved: false, noSpeed: false, immobile: false };

export function movementConditions(statuses: ReadonlySet<string> | undefined): MovementConditions {
    const has = (...ids: string[]) => ids.some((id) => statuses?.has(id));
    return {
        halved: has('slowed', 'prone'),
        noSpeed: has('restrained'),
        immobile: has('immobilized', 'unconscious'),
    };
}

/** Montant calculé sur la vitesse, sous ces états ; arrondi au pied supérieur quand il est divisé. */
export function reducedSpeed(feet: number, conditions: MovementConditions): number {
    if (conditions.immobile || conditions.noSpeed) return 0;
    return conditions.halved ? Math.ceil(feet / 2) : feet;
}

/**
 * Composition du budget d'un mode : part calculée sur la vitesse, et part à ne plus diviser (déjà réduite, ou gagnée
 * sous Slowed / Prone). Le reste du budget est une distance fixe entière. Le budget fait foi : des parts qui le
 * dépassent (budget remis à zéro ailleurs) sont rognées à la lecture.
 */
export interface Share {
    speedFull: number;
    speedReduced: number;
    fixedReduced: number;
}
export type MovementShares = Partial<Record<BudgetMode, Share>>;

export interface Movement {
    budget: MovementBudget;
    shares: MovementShares;
}

const MODES: BudgetMode[] = ['walk', 'swim', 'fly', 'blink'];

interface Parts extends Share {
    fixedFull: number;
}

function parts(total: number, share: Share | undefined): Parts {
    let rest = total;
    const take = (n: number | undefined) => {
        const taken = Math.min(rest, n ?? 0);
        rest -= taken;
        return taken;
    };
    const speedReduced = take(share?.speedReduced);
    const speedFull = take(share?.speedFull);
    const fixedReduced = take(share?.fixedReduced);
    return { speedReduced, speedFull, fixedReduced, fixedFull: rest };
}

function transform(budget: Partial<MovementBudget> | undefined | null, shares: MovementShares | undefined | null, change: (p: Parts, mode: BudgetMode) => void): Movement {
    const result: Movement = { budget: { walk: 0, swim: 0, fly: 0, blink: 0 }, shares: {} };
    for (const mode of MODES) {
        const p = parts(budget?.[mode] ?? 0, shares?.[mode]);
        change(p, mode);
        result.budget[mode] = p.speedFull + p.speedReduced + p.fixedFull + p.fixedReduced;
        result.shares[mode] = { speedFull: p.speedFull, speedReduced: p.speedReduced, fixedReduced: p.fixedReduced };
    }
    return result;
}

/** Ajoute un déplacement ; `halved` : gagné sous Slowed ou Prone, à ne plus diviser. */
export function gainMovement(
    budget: Partial<MovementBudget> | undefined | null,
    shares: MovementShares | undefined | null,
    mode: BudgetMode,
    feet: number,
    { fromSpeed, halved }: { fromSpeed: boolean; halved: boolean },
): Movement {
    return transform(budget, shares, (p, m) => {
        if (m !== mode) return;
        if (fromSpeed) p[halved ? 'speedReduced' : 'speedFull'] += feet;
        else p[halved ? 'fixedReduced' : 'fixedFull'] += feet;
    });
}

/** Dépense : la vitesse d'abord, la distance fixe (que Restrained laisse) ensuite. */
export function spendMovement(
    budget: Partial<MovementBudget> | undefined | null,
    shares: MovementShares | undefined | null,
    mode: BudgetMode,
    cost: number,
): Movement {
    return transform(budget, shares, (p, m) => {
        if (m !== mode) return;
        let rest = cost;
        for (const key of ['speedFull', 'speedReduced', 'fixedFull', 'fixedReduced'] as const) {
            const taken = Math.min(rest, p[key]);
            p[key] -= taken;
            rest -= taken;
        }
    });
}

/** Ce qui reste du budget sous ces états. Sans effet la deuxième fois : rien n'est divisé deux fois ni rendu. */
export function applyConditions(
    budget: Partial<MovementBudget> | undefined | null,
    shares: MovementShares | undefined | null,
    conditions: MovementConditions,
): Movement {
    return transform(budget, shares, (p) => {
        if (conditions.immobile) {
            p.speedFull = p.speedReduced = p.fixedFull = p.fixedReduced = 0;
            return;
        }
        if (conditions.noSpeed) p.speedFull = p.speedReduced = 0;
        if (conditions.halved) {
            const half = Math.ceil((p.speedFull + p.fixedFull) / 2);
            const speedHalf = Math.min(half, Math.ceil(p.speedFull / 2));
            p.speedReduced += speedHalf;
            p.fixedReduced += half - speedHalf;
            p.speedFull = p.fixedFull = 0;
        }
    });
}
