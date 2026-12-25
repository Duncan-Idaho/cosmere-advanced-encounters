// Effet des états sur le déplacement, lu dans la vitesse que publie le socle.
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import type { Modifier, MovementMode, SpeedAnswer } from '@src/declarations/cosmere-enhanced-system/types';
import type { BudgetMode, MovementBudget } from './engine';

export interface MovementConditions {
    /** Vitesse divisée par deux, une seule fois. */
    halved: boolean;
    /** Aucun déplacement calculé sur la vitesse ; une distance fixe reste permise. */
    noSpeed: boolean;
    /** Aucun déplacement. */
    immobile: boolean;
}

export const NO_CONDITIONS: MovementConditions = { halved: false, noSpeed: false, immobile: false };

const SPEED_MODES: MovementMode[] = ['walk', 'swim', 'fly'];

/**
 * Ce que les états font à un mode de déplacement. `halves` dit si un modificateur divise la vitesse : la comparaison de
 * `value` et de `system` ne le montre pas quand la vitesse est nulle (pas de vol, Restrained), alors qu'une distance fixe
 * se divise encore.
 */
function conditionsOf({ value, system, movement, modifiers }: SpeedAnswer, halves: (modifier: Modifier) => boolean): MovementConditions {
    return {
        halved: (movement === 'normal' && value < system) || modifiers.some(halves),
        noSpeed: movement === 'fixedOnly',
        immobile: movement === 'none',
    };
}

/** Le socle ne connaît pas `blink` : il ne subit que ce qui touche tous les modes. */
export function movementConditions(
    speed: Record<MovementMode, SpeedAnswer>,
    mode: BudgetMode,
    halves: (modifier: Modifier, mode: MovementMode) => boolean,
): MovementConditions {
    const of = (one: MovementMode) => conditionsOf(speed[one], (modifier) => halves(modifier, one));
    if (mode !== 'blink') return of(mode);
    const all = SPEED_MODES.map(of);
    return {
        halved: all.every(({ halved }) => halved),
        noSpeed: all.every(({ noSpeed }) => noSpeed),
        immobile: all.every(({ immobile }) => immobile),
    };
}

/** Montant calculé sur la vitesse, sous ces états ; arrondi au pied supérieur quand il est divisé. */
export function reducedSpeed(feet: number, conditions: MovementConditions): number {
    if (conditions.immobile || conditions.noSpeed) return 0;
    return conditions.halved ? Math.ceil(feet / 2) : feet;
}

/**
 * Composition du budget d'un mode : part calculée sur la vitesse, et part à ne plus diviser (déjà réduite, ou gagnée
 * sous une vitesse divisée). Le reste du budget est une distance fixe entière. Le budget fait foi : des parts qui le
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

/** Ajoute un déplacement ; `halved` : gagné sous une vitesse divisée, à ne plus diviser. */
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

/** Dépense : la vitesse d'abord, la distance fixe (qu'un état peut laisser) ensuite. */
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
    conditionsFor: (mode: BudgetMode) => MovementConditions,
): Movement {
    return transform(budget, shares, (p, mode) => {
        const conditions = conditionsFor(mode);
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
