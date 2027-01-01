// Le socle, Cosmere Enhanced System : les règles des états, les étapes de tour et ce que fait une action. Requis, sans
// repli : ce module ne lit les états que par lui.
import type { CosmereEnhancedSystemApi } from '@src/declarations/cosmere-enhanced-system/types';
import { itemCost, type ActionCost } from './action-rules/engine';
import { MODULE_ID } from './constants';

export const ENHANCED_SYSTEM = 'cosmere-enhanced-system';

/** L'API du socle, posée à son `init`. */
export function ces(): CosmereEnhancedSystemApi {
    return (game.modules!.get(ENHANCED_SYSTEM) as unknown as { api: CosmereEnhancedSystemApi }).api;
}

/**
 * Coût de base d'un usage de cet objet, à cet instant : celui du catalogue (celui du maintien tant que dure l'effet),
 * sinon celui de l'objet. À lire avant que l'usage ne pose l'effet, et sans le garder d'un usage à l'autre.
 */
export function baseCost(item: unknown): ActionCost {
    return itemCost(item, ces().catalog.find(item as never)?.cost);
}

/**
 * Foundry n'installe pas une dépendance ajoutée par une mise à jour, et ouvre le monde sans elle : le dire au MJ, au lieu
 * d'un suivi de combat qui ne s'affiche pas sans explication.
 */
export function warnIfMissing(): void {
    if (game.modules!.get(ENHANCED_SYSTEM)?.active || !game.user!.isGM) return;
    ui.notifications!.error(game.i18n!.localize(`${MODULE_ID}.warning.missingEnhancedSystem`), { permanent: true });
}
