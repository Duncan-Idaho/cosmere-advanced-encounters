// Déplacement ajouté par une action : registre, recherche et calcul.
// Aucune détection dans le texte : une action n'ajoute du déplacement que si elle figure dans le registre
// (enregistrement d'un module) ou dans la liste intégrée (indexée par empreinte de son identifiant).
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import { gainMovement, MovementConditions, NO_CONDITIONS, reducedSpeed } from './conditions';
import { sha256Hex } from './sha256';

export type MovementMode = 'walk' | 'fly' | 'swim';
export type BudgetMode = MovementMode | 'blink';
export type MovementBudget = Record<BudgetMode, number>;

/** Ce que voit une fonction `compute` (et la demande au joueur). */
export interface MovementContext {
    actor: any;
    item: any;
    combatant: any;
    /** Options d'usage du système ; `consumeResponse` y porte la ressource dépensée. */
    options: any;
    /** États qui pèsent sur le déplacement, relus à chaque appel ; absent : aucun. */
    conditions?: () => MovementConditions;
    /** Pieds retirés à la vitesse (après s'être relevé), avant toute fraction ou moitié ; absent : aucun. */
    speedPenalty?: () => number;
}

export type MovementDistance =
    | { feet: number }
    /** Fraction de la vitesse du mode. */
    | { rate: 1 | 0.5 | 0.25 }
    /** Lue dans la description de l'objet (groupe nommé `feet`) ; sans correspondance : `fallback`. */
    | { regex: RegExp; fallback?: MovementDistance }
    /** `null` : demander au joueur. */
    | { compute: (ctx: MovementContext) => number | null };

export interface MovementEntry {
    /** Absent avec `ask` : la demande part d'un champ vide. */
    distance?: MovementDistance;
    /** Défaut : mode de déplacement du jeton. */
    mode?: MovementMode;
    /** Montant variable : demander au joueur, prérempli par `distance`. */
    ask?: boolean;
    /** Empreintes (SHA-256 hex, préfixe accepté) des textes relus : choisissent entre variantes. */
    texts?: string[];
}

export type MovementEntries = MovementEntry | MovementEntry[];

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

const PREFIXE_EMPREINTE = 'cosmere-advanced-encounters/movement:';
const MODES: readonly string[] = ['walk', 'fly', 'swim'];

const clesIntegrees = new Map<string, string>();
/** Clé de la liste intégrée : `sha256("cosmere-advanced-encounters/movement:" + systemId)`, en cache. */
export function builtinKey(systemId: string): string {
    let cle = clesIntegrees.get(systemId);
    if (cle === undefined) {
        cle = sha256Hex(PREFIXE_EMPREINTE + systemId);
        clesIntegrees.set(systemId, cle);
    }
    return cle;
}

/** Vitesse diminuée de ce que le combattant perd, jamais sous 0. */
export function penalizedSpeed(speed: number, penalty: number): number {
    return Math.max(0, speed - penalty);
}

/** Texte de la description : balises retirées, espaces réduits. */
export function plainText(html: string | undefined | null): string {
    return (html ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
}

const empreintesTextes = new Map<string, string>();
/** Empreinte du texte d'une action (comme le relevé) : SHA-256 hex du texte en minuscules. */
export function textFingerprint(html: string | undefined | null): string {
    const texte = plainText(html).toLowerCase();
    let empreinte = empreintesTextes.get(texte);
    if (empreinte === undefined) {
        empreinte = sha256Hex(texte);
        empreintesTextes.set(texte, empreinte);
    }
    return empreinte;
}

function validerDistance(distance: unknown, chemin: string): void {
    if (typeof distance !== 'object' || distance === null) throw new Error(`${chemin}: distance must be an object`);
    const d = distance as Record<string, unknown>;
    if ('feet' in d) {
        if (typeof d.feet !== 'number' || !(d.feet >= 0)) throw new Error(`${chemin}.feet must be a number >= 0`);
    } else if ('rate' in d) {
        if (d.rate !== 1 && d.rate !== 0.5 && d.rate !== 0.25) throw new Error(`${chemin}.rate must be 1, 0.5 or 0.25`);
    } else if ('regex' in d) {
        if (!(d.regex instanceof RegExp)) throw new Error(`${chemin}.regex must be a RegExp`);
        if (d.fallback !== undefined) validerDistance(d.fallback, `${chemin}.fallback`);
    } else if ('compute' in d) {
        if (typeof d.compute !== 'function') throw new Error(`${chemin}.compute must be a function`);
    } else {
        throw new Error(`${chemin}: expected feet, rate, regex or compute`);
    }
}

function normaliser(systemId: string, entries: MovementEntries): MovementEntry[] {
    const liste = Array.isArray(entries) ? entries : [entries];
    if (liste.length === 0) throw new Error(`registerMovement(${systemId}): no entry`);
    liste.forEach((entry, i) => {
        const chemin = `registerMovement(${systemId})[${i}]`;
        if (typeof entry !== 'object' || entry === null) throw new Error(`${chemin} must be an object`);
        if (entry.distance === undefined && !entry.ask) throw new Error(`${chemin}: distance is required without ask`);
        if (entry.distance !== undefined) validerDistance(entry.distance, `${chemin}.distance`);
        if (entry.mode !== undefined && !MODES.includes(entry.mode)) throw new Error(`${chemin}.mode must be walk, fly or swim`);
        if (entry.texts !== undefined && !(Array.isArray(entry.texts) && entry.texts.every((t) => typeof t === 'string'))) {
            throw new Error(`${chemin}.texts must be an array of strings`);
        }
    });
    return liste.map((entry) => ({ ...entry }));
}

export class MovementRegistry {
    private readonly modules = new Map<string, MovementEntry[]>();
    private readonly integree: Map<string, MovementEntry[]>;

    /** `builtin` : liste intégrée, indexée par `builtinKey(systemId)`. */
    constructor(builtin: Record<string, MovementEntries> = {}) {
        this.integree = new Map(Object.entries(builtin).map(([cle, entries]) => [cle.toLowerCase(), normaliser(cle, entries)]));
    }

    /** Enregistrement d'un module, par identifiant en clair ; remplace l'entrée intégrée et tout enregistrement antérieur. */
    register(systemId: string, entries: MovementEntries): void {
        if (typeof systemId !== 'string' || systemId === '') throw new Error('registerMovement: systemId must be a non-empty string');
        this.modules.set(systemId, normaliser(systemId, entries));
    }

    /** Variantes connues pour cet identifiant : registre des modules, puis liste intégrée. */
    find(systemId: string | undefined | null): MovementEntry[] | undefined {
        if (!systemId) return undefined;
        return this.modules.get(systemId) ?? this.integree.get(builtinKey(systemId));
    }

    /** L'entrée qui s'applique à cet objet, ou `undefined` s'il n'en a pas. */
    entryFor(item: any): MovementEntry | undefined {
        const variantes = this.find(item?.system?.id);
        if (!variantes) return undefined;
        return selectVariant(variantes, item?.system?.description?.value);
    }
}

/** Plusieurs variantes : celle dont une empreinte correspond au texte ; aucune : la première. */
export function selectVariant(variantes: MovementEntry[], descriptionHtml: string | undefined | null): MovementEntry {
    if (variantes.length === 1) return variantes[0];
    const empreinte = textFingerprint(descriptionHtml);
    return variantes.find((v) => v.texts?.some((t) => t !== '' && empreinte.startsWith(t.toLowerCase()))) ?? variantes[0];
}

/** Mode du budget : celui de l'entrée, sinon celui du jeton, sinon la marche. */
export function movementMode(entry: MovementEntry, ctx: MovementContext): BudgetMode {
    return entry.mode ?? (ctx.combatant?.token?.movementAction as BudgetMode | undefined) ?? 'walk';
}

function nombreValide(n: unknown): number | null {
    return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Vitesse du mode, en pieds : réduction après s'être relevé, puis fraction, puis états. `null` : l'acteur n'a pas de
 * vitesse dans ce mode.
 */
export function effectiveSpeed(ctx: Pick<MovementContext, 'actor' | 'conditions' | 'speedPenalty'>, mode: BudgetMode, fraction = 1): number | null {
    const vitesse = nombreValide(ctx.actor?.system?.movement?.[mode]?.rate?.value);
    if (vitesse === null) return null;
    return reducedSpeed(penalizedSpeed(vitesse, ctx.speedPenalty?.() ?? 0) * fraction, ctx.conditions?.() ?? NO_CONDITIONS);
}

/** Distance en pieds (`null` : inconnue, à demander), et si elle vient de la vitesse. */
function resolve(distance: MovementDistance | undefined, ctx: MovementContext, mode: BudgetMode): { feet: number | null; fromSpeed: boolean } {
    const fixed = (feet: number | null) => ({ feet, fromSpeed: false });
    if (!distance) return fixed(null);
    if ('feet' in distance) return fixed(nombreValide(distance.feet));
    if ('rate' in distance) {
        const feet = effectiveSpeed(ctx, mode, distance.rate);
        return { feet, fromSpeed: feet !== null };
    }
    if ('regex' in distance) {
        const correspondance = plainText(ctx.item?.system?.description?.value).match(distance.regex);
        const pieds = correspondance?.groups?.feet !== undefined ? nombreValide(parseFloat(correspondance.groups.feet)) : null;
        return pieds !== null ? fixed(pieds) : resolve(distance.fallback, ctx, mode);
    }
    return fixed(nombreValide(distance.compute(ctx)));
}

/** Distance en pieds, ou `null` quand elle est inconnue (à demander). */
export function resolveDistance(distance: MovementDistance | undefined, ctx: MovementContext, mode: BudgetMode): number | null {
    return resolve(distance, ctx, mode).feet;
}

/** Budget copié (le drapeau n'est jamais modifié en place), drapeau absent compris. */
export function addToBudget(flag: Partial<MovementBudget> | undefined | null, mode: BudgetMode, feet: number): MovementBudget {
    const budget: MovementBudget = { walk: 0, swim: 0, fly: 0, blink: 0, ...(flag ?? {}) };
    budget[mode] = (budget[mode] ?? 0) + feet;
    return budget;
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
    /** Calculé sur la vitesse (`rate`, directement ou en repli d'une `regex`). */
    fromSpeed: boolean;
}

export function planMovement(registry: MovementRegistry, ctx: MovementContext): MovementPlan | undefined {
    const entry = registry.entryFor(ctx.item);
    if (!entry) return undefined;
    const mode = movementMode(entry, ctx);
    // Immobilized, Unconscious : rien, et rien à demander.
    if (ctx.conditions?.().immobile) return { entry, mode, feet: 0, ask: false, fromSpeed: false };
    const { feet, fromSpeed } = resolve(entry.distance, ctx, mode);
    return { entry, mode, feet, ask: entry.ask === true || feet === null, fromSpeed };
}

async function completePlan(plan: MovementPlan, ctx: MovementContext, asker: MovementAsker): Promise<MovementResult | undefined> {
    const { entry, mode } = plan;
    const feet = plan.ask ? nombreValide(await asker({ ctx, entry, mode, feet: plan.feet })) : plan.feet;
    // L'état a pu arriver pendant que le joueur répondait.
    if (!feet || ctx.conditions?.().immobile) return undefined;
    return { mode, feet };
}

/** Déplacement que l'action ajoute ; `undefined` : rien (action inconnue, ou aucun montant). */
export async function movementFor(registry: MovementRegistry, ctx: MovementContext, asker: MovementAsker = defaultAsker): Promise<MovementResult | undefined> {
    const plan = planMovement(registry, ctx);
    return plan && completePlan(plan, ctx, asker);
}

/** Le drapeau est relu au moment d'écrire : il a pu changer pendant que le joueur répondait. */
async function addToCombatant(ctx: MovementContext, flagScope: string, resultat: MovementResult, fromSpeed: boolean): Promise<void> {
    const { budget, shares } = gainMovement(
        ctx.combatant.getFlag(flagScope, 'remainingMovementFromLastAction'),
        ctx.combatant.getFlag(flagScope, 'movementShares'),
        resultat.mode,
        resultat.feet,
        { fromSpeed, halved: ctx.conditions?.().halved === true },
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
    registry: MovementRegistry,
    ctx: MovementContext,
    flagScope: string,
    asker: MovementAsker = defaultAsker,
): StartedMovement {
    const plan = planMovement(registry, ctx);
    if (!plan) return { asked: false, done: Promise.resolve(undefined) };
    const done = completePlan(plan, ctx, asker).then(async (resultat) => {
        if (resultat) await addToCombatant(ctx, flagScope, resultat, plan.fromSpeed);
        return resultat;
    });
    return { asked: plan.ask, done };
}

/** Comme `startMovement`, en attendant la fin. */
export async function applyMovement(
    registry: MovementRegistry,
    ctx: MovementContext,
    flagScope: string,
    asker: MovementAsker = defaultAsker,
): Promise<MovementResult | undefined> {
    return startMovement(registry, ctx, flagScope, asker).done;
}
