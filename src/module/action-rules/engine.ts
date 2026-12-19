// Règles d'action données par d'autres modules : filtres des groupes d'actions réservées, coût effectif d'un usage.
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).

/** Types de coût du système : action, réaction, action gratuite, action spéciale. */
const COST_TYPES: readonly string[] = ['act', 'rea', 'fre', 'spe'];

/** Coût d'un usage. `type` absent ou hors de cette liste : action sans coût, que le module ne décompte pas. */
export interface ActionCost {
    type?: string | null;
    value?: number | null;
}

export interface ActionContext {
    /** L'objet utilisé, le même au contrôle et au décompte. */
    item: any;
    actor: any;
    combatant: any;
    /** L'action est déclenchée par une autre (événement `use-item` du système). */
    triggered: boolean;
}

export type ActionFilter = (ctx: ActionContext) => boolean;
/** Rend ce qui change dans le coût (`type`, `value` ou les deux) ; rien : coût inchangé. */
export type ActionCostModifier = (ctx: ActionContext & { cost: Readonly<ActionCost> }) => Partial<ActionCost> | null | undefined | void;

/** Le coût écrit sur l'objet. Une réaction en vaut toujours une, quelle que soit la valeur saisie. */
export function itemCost(item: any): ActionCost {
    const { type, value } = item.system.activation.cost;
    return { type, value: type === 'rea' ? 1 : value };
}

function checkRegistration(method: string, id: unknown, fn: unknown): void {
    if (typeof id !== 'string' || id === '') throw new Error(`${method}: id must be a non-empty string`);
    if (typeof fn !== 'function') throw new Error(`${method}(${id}): expected a function`);
}

function isValid({ type, value }: ActionCost): boolean {
    if (!type || !COST_TYPES.includes(type)) return false;
    if (type === 'fre' || type === 'spe') return true;
    return Number.isInteger(value) && value! >= 0;
}

/** Coûts d'un même usage : calculés une fois par combattant, au contrôle, et repris au décompte. */
export class UsageCosts {
    private readonly costs = new Map<any, ActionCost>();
    constructor(private readonly rules: ActionRules, private readonly keepCost?: boolean) {}

    for(ctx: ActionContext): ActionCost {
        let cost = this.costs.get(ctx.combatant);
        if (!cost) {
            cost = this.rules.costOf(ctx, this.keepCost);
            this.costs.set(ctx.combatant, cost);
        }
        return cost;
    }
}

export class ActionRules {
    private readonly filters = new Map<string, ActionFilter>();
    private readonly modifiers = new Map<string, ActionCostModifier>();
    /** Par objet, puis par chaîne (`''` : action non déclenchée). */
    private readonly usages = new WeakMap<object, Map<string, UsageCosts>>();

    registerFilter(id: string, filter: ActionFilter): void {
        checkRegistration('registerActionFilter', id, filter);
        this.filters.set(id, filter);
    }

    registerCost(id: string, modifier: ActionCostModifier): void {
        checkRegistration('registerActionCost', id, modifier);
        this.modifiers.set(id, modifier);
    }

    hasFilter(id: string): boolean {
        return this.filters.has(id);
    }

    /** Filtre inconnu (module désactivé) ou en erreur : le groupe reste fermé. */
    matches(id: string, ctx: ActionContext): boolean {
        const filter = this.filters.get(id);
        if (!filter) return false;
        try {
            return filter(ctx) === true;
        } catch (error) {
            console.error(`cosmere-advanced-encounters: action filter "${id}" failed`, error);
            return false;
        }
    }

    /**
     * Coût effectif : celui de l'objet (0 pour une action déclenchée, sauf `keepCost`), puis chaque modificateur, dans
     * l'ordre d'enregistrement.
     */
    costOf(ctx: ActionContext, keepCost: boolean = !ctx.triggered): ActionCost {
        let cost = itemCost(ctx.item);
        if (!keepCost) cost = { ...cost, value: 0 };
        for (const [id, modifier] of this.modifiers) {
            try {
                const change = modifier({ ...ctx, cost: Object.freeze({ ...cost }) });
                if (!change) continue;
                const next = { ...cost, ...change };
                if (!isValid(next)) throw new Error(`invalid cost ${JSON.stringify(change)}`);
                cost = next;
            } catch (error) {
                console.error(`cosmere-advanced-encounters: action cost "${id}" ignored`, error);
            }
        }
        return cost;
    }

    /** Au contrôle, avant l'usage : un usage précédent annulé ne laisse rien. */
    startUsage(item: object, chain = '', keepCost?: boolean): UsageCosts {
        const usage = new UsageCosts(this, keepCost);
        const byChain = this.usages.get(item) ?? new Map<string, UsageCosts>();
        this.usages.set(item, byChain.set(chain, usage));
        return usage;
    }

    /** Au décompte, après l'usage : les coûts du contrôle. */
    takeUsage(item: object, chain = '', keepCost?: boolean): UsageCosts {
        const usage = this.usages.get(item)?.get(chain) ?? new UsageCosts(this, keepCost);
        this.usages.get(item)?.delete(chain);
        return usage;
    }
}

/**
 * Groupe où prendre ce coût, en entier : un groupe réservé qui accepte l'action d'abord, sinon un groupe ordinaire.
 * Un coût nul ne prend rien à la réserve : l'action reste ordinaire.
 */
export function chooseGroup<G extends { remaining: number; filter?: string }>(
    groups: G[],
    cost: number,
    matches: (filter: string) => boolean,
): G | undefined {
    const open = groups.filter((g) => g.remaining >= cost && (g.filter === undefined || matches(g.filter)));
    return open.find((g) => (g.filter !== undefined) === cost > 0) ?? open[0];
}
