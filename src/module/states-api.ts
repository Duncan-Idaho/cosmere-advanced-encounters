// API ouverte aux autres modules : ce que les états permettent (voir le README, « Conditions, for other modules »).
// Ce sont les fonctions que le module emploie lui-même ; aucune n'attend d'enregistrement, donc aucun hook.
import type { AdvancedCosmereCombatant } from './documents/combatant';
import type { CosmereActor, CosmereItem } from '@system/documents';
import { MODULE_ID } from './constants';
import { getSpeed } from './helpers/movement';
import type { BudgetMode } from './movement/engine';
import { canStandUp, standUp } from './stand-up';
import { getForbiddingStatus } from './turn-states';

export interface StatesApi {
    /** Identifiant de l'état qui interdit cette action à cet acteur ; `null` si aucun. N'avertit pas. */
    getForbiddingStatus(actor: CosmereActor, item: CosmereItem): string | null;
    /** Vrai si l'utilisateur de ce client peut relever ce combattant. */
    canStandUp(combatant: AdvancedCosmereCombatant): boolean;
    /** Relève le combattant ; résolue une fois tout écrit : `true`, ou `false` s'il n'a pas été relevé par cet appel. */
    standUp(combatant: AdvancedCosmereCombatant): Promise<boolean>;
    /** Vitesse dans ce mode, en pieds, après les états ; `null` si l'acteur n'a pas de vitesse dans ce mode. */
    getSpeed(combatant: AdvancedCosmereCombatant, mode: BudgetMode): number | null;
}

export const statesApi: StatesApi = { getForbiddingStatus, canStandUp, standUp, getSpeed };

/** À `init` : pose l'API sur le module. */
export function exposeStatesApi(): void {
    const module = game.modules?.get(MODULE_ID) as unknown as { api?: Record<string, unknown> } | undefined;
    if (module) module.api = { ...(module.api ?? {}), ...statesApi };
}
