// API ouverte aux autres modules : groupes d'actions réservées et coût effectif d'une action (voir le README).
//
//   Hooks.once('cosmere-advanced-encounters.registerActions', (api) => {
//       api.registerActionFilter('my-module.strikes', ({ item }) => item.system.id === 'my-strike');
//       api.registerActionCost('my-module.free-strike', ({ item }) => item.system.id === 'my-strike' ? { value: 0 } : undefined);
//   });
//
// L'API est posée sur le module à `init` ; le hook est émis à `ready`, une fois tous les modules chargés.
import type { AdvancedCosmereCombatant } from '../documents/combatant';
import { MODULE_ID } from '../constants';
import { TriggerChains } from './chains';
import { ActionCostModifier, ActionFilter, ActionRules } from './engine';
import { FREE_STRIKE_FILTER, isFreeStrike } from './free-strike';
import { getRemainingReactions, useOrdinaryReaction } from './reactions';
import { TRIGGERED_PAID } from './triggered-paid-list';

export const REGISTER_ACTIONS_HOOK = `${MODULE_ID}.registerActions`;

export const actionRules = new ActionRules();
export const triggerChains = new TriggerChains(TRIGGERED_PAID);
actionRules.registerFilter(FREE_STRIKE_FILTER, ({ item }) => isFreeStrike(item));

export interface ReservedActionGroup {
    /** Nom du groupe, affiché au survol dans le tracker ; un groupe du même nom est remplacé. */
    name: string;
    /** Nombre d'actions. */
    count: number;
    /** Identifiant d'un filtre enregistré. */
    filter: string;
    /** Actions (`'act'`, par défaut) ou réactions (`'rea'`). */
    type?: 'act' | 'rea';
}

export interface ActionsApi {
    registerActionFilter(id: string, filter: ActionFilter): void;
    registerActionCost(id: string, modifier: ActionCostModifier): void;
    /** Réserve des actions au combattant, jusqu'au début de son prochain tour. */
    addActionGroup(combatant: AdvancedCosmereCombatant, group: ReservedActionGroup): Promise<void>;
    /** Réactions ordinaires restantes, sans les réservées ; `null` tant que le décompte n'existe pas. */
    getRemainingReactions(combatant: AdvancedCosmereCombatant): number | null;
    /** Décompte une réaction ordinaire sous ce nom ; `false`, sans rien écrire, si c'est impossible. */
    useReaction(combatant: AdvancedCosmereCombatant, reaction: { name: string }): Promise<boolean>;
}

export const actionsApi: ActionsApi = {
    getRemainingReactions,
    useReaction: useOrdinaryReaction,
    registerActionFilter: (id, filter) => actionRules.registerFilter(id, filter),
    registerActionCost: (id, modifier) => actionRules.registerCost(id, modifier),
    addActionGroup: async (combatant, { name, count, filter, type = 'act' }) => {
        if (typeof name !== 'string' || name === '' || name === 'base') {
            throw new Error('addActionGroup: name must be a non-empty string other than "base"');
        }
        if (!Number.isInteger(count) || count < 1) throw new Error(`addActionGroup(${name}): count must be an integer >= 1`);
        if (!actionRules.hasFilter(filter)) throw new Error(`addActionGroup(${name}): unknown filter "${filter}"`);
        if (type !== 'act' && type !== 'rea') throw new Error(`addActionGroup(${name}): type must be 'act' or 'rea'`);
        await combatant.addReservedActionGroup(name, count, filter, type);
    },
};

/** À `init` : pose l'API sur le module. */
export function exposeActionsApi(): void {
    const module = game.modules?.get(MODULE_ID) as unknown as { api?: Record<string, unknown> } | undefined;
    if (module) module.api = { ...(module.api ?? {}), ...actionsApi };
}

/** À `ready` : invite les autres modules à enregistrer leurs filtres et leurs coûts. */
export function callRegisterActionsHook(): void {
    (Hooks.callAll as (hook: string, ...args: unknown[]) => boolean)(REGISTER_ACTIONS_HOOK, actionsApi);
}
