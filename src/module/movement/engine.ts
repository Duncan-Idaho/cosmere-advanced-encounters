// Déplacement ajouté par une action : calcul, demande au joueur, budget du combattant.
// Quelles actions déplacent, et de combien : le catalogue du socle (`catalog.find(item).movement`).
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import type { ActionRule, MovementMode } from '@src/declarations/cosmere-enhanced-system/types';
import { gainMovement, MovementConditions, reducedSpeed } from './conditions';

export type BudgetMode = MovementMode | 'blink';
export type MovementBudget = Record<BudgetMode, number>;
export type MovementEntry = NonNullable<ActionRule['movement']>;

/** La vitesse d'un mode, avant les états, et ce que les états en font. */
export interface ModeSpeed {
    /** En pieds ; `null` : l'acteur n'a pas de vitesse dans ce mode. */
    feet: number | null;
    conditions: MovementConditions;
}

export interface MovementContext {
    item: any;
    combatant: any;
    /** Relue à chaque appel : un état peut arriver pendant que le joueur répond. */
    speed: (mode: BudgetMode) => ModeSpeed;
}

/** Demande au joueur ; `feet` est le montant prérempli (`null` : champ vide). `null` en retour : aucun. */
export interface MovementQuestion {
    ctx: MovementContext;
    entry: MovementEntry;
    mode: BudgetMode;
    feet: number | null;
}
export type MovementAsker = (question: MovementQuestion) => number | null | Promise<number | null>;

/** Sans moyen de demander (essais) : garde le montant prérempli, sinon rien. En jeu : `popupAsker`. */
export const defaultAsker: MovementAsker = ({ feet }) => feet;

/** Mode du budget : celui de l'entrée, sinon celui du jeton, sinon la marche. */
export function movementMode(entry: MovementEntry, ctx: Pick<MovementContext, 'combatant'>): BudgetMode {
    return entry.mode ?? (ctx.combatant?.token?.movementAction as BudgetMode | undefined) ?? 'walk';
}

function nombreValide(n: unknown): number | null {
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Vitesse en pieds : fraction, puis états, avec un seul arrondi. `null` : pas de vitesse dans ce mode. La vitesse nette du
 * socle est déjà arrondie : en prendre une fraction arrondirait deux fois.
 */
export function effectiveSpeed({ feet, conditions }: ModeSpeed, fraction = 1): number | null {
    return feet === null ? null : reducedSpeed(Math.max(0, feet) * fraction, conditions);
}

export interface MovementResult {
    mode: BudgetMode;
    feet: number;
}

/** Ce que l'action va ajouter, avant toute demande au joueur. */
export interface MovementPlan {
    entry: MovementEntry;
    mode: BudgetMode;
    /** Montant calculé (prérempli s'il faut demander) ; `null` : inconnu. */
    feet: number | null;
    ask: boolean;
    /** Calculé sur la vitesse (`rate`). */
    fromSpeed: boolean;
}

export function planMovement(entry: MovementEntry, ctx: MovementContext): MovementPlan {
    const mode = movementMode(entry, ctx);
    const speed = ctx.speed(mode);
    // Aucun déplacement possible : rien, et rien à demander.
    if (speed.conditions.immobile) return { entry, mode, feet: 0, ask: false, fromSpeed: false };
    const { distance } = entry;
    if ('rate' in distance) {
        const feet = effectiveSpeed(speed, distance.rate);
        return { entry, mode, feet, ask: entry.ask === true || feet === null, fromSpeed: feet !== null };
    }
    // 0 pied à demander : le texte de l'action ne dit pas de montant, la demande part d'un champ vide.
    const feet = entry.ask && distance.feet === 0 ? null : nombreValide(distance.feet);
    return { entry, mode, feet, ask: entry.ask === true, fromSpeed: false };
}

async function completePlan(plan: MovementPlan, ctx: MovementContext, asker: MovementAsker): Promise<MovementResult | undefined> {
    const { entry, mode } = plan;
    const feet = plan.ask ? nombreValide(await asker({ ctx, entry, mode, feet: plan.feet })) : plan.feet;
    // L'état a pu arriver pendant que le joueur répondait.
    if (!feet || ctx.speed(mode).conditions.immobile) return undefined;
    return { mode, feet };
}

/** Le drapeau est relu au moment d'écrire : il a pu changer pendant que le joueur répondait. */
async function addToCombatant(ctx: MovementContext, flagScope: string, resultat: MovementResult, fromSpeed: boolean): Promise<void> {
    const { budget, shares } = gainMovement(
        ctx.combatant.getFlag(flagScope, 'remainingMovementFromLastAction'),
        ctx.combatant.getFlag(flagScope, 'movementShares'),
        resultat.mode,
        resultat.feet,
        { fromSpeed, halved: ctx.speed(resultat.mode).conditions.halved },
    );
    // Les parts d'abord : le budget relance un déplacement en attente, qui les lit.
    await ctx.combatant.setFlag(flagScope, 'movementShares', shares);
    await ctx.combatant.setFlag(flagScope, 'remainingMovementFromLastAction', budget);
}

export interface StartedMovement {
    /** Le joueur doit répondre : l'appelant n'attend pas `done` (le décompte de l'action ne doit pas tarder). */
    asked: boolean;
    done: Promise<MovementResult | undefined>;
}

/** Ajoute au budget `remainingMovementFromLastAction` du combattant le déplacement donné par l'action. */
export function startMovement(
    entry: MovementEntry | undefined,
    ctx: MovementContext,
    flagScope: string,
    asker: MovementAsker = defaultAsker,
): StartedMovement {
    if (!entry) return { asked: false, done: Promise.resolve(undefined) };
    const plan = planMovement(entry, ctx);
    const done = completePlan(plan, ctx, asker).then(async (resultat) => {
        if (resultat) await addToCombatant(ctx, flagScope, resultat, plan.fromSpeed);
        return resultat;
    });
    return { asked: plan.ask, done };
}
