// API ouverte aux autres modules pour déclarer le déplacement ajouté par leurs actions.
//
//   Hooks.once('cosmere-advanced-encounters.registerMovement', (api) => {
//       api.registerMovement('my-action-id', { distance: { rate: 1 } });
//   });
//
// L'API est posée sur le module à `init` ; le hook est émis à `ready`, une fois tous les modules chargés.
import { MODULE_ID } from '../constants';
import { BUILTIN_MOVEMENTS } from './builtin-list';
import { MovementAsker, MovementEntries, MovementRegistry } from './engine';
import { popupAsker } from './popup';

export const REGISTER_MOVEMENT_HOOK = `${MODULE_ID}.registerMovement`;

export const movementRegistry = new MovementRegistry(BUILTIN_MOVEMENTS);

let asker: MovementAsker = popupAsker;
/** Demande au joueur un montant variable (popup) ; remplaçable pour les essais. */
export function getMovementAsker(): MovementAsker {
    return asker;
}
export function setMovementAsker(nouveau: MovementAsker | undefined): void {
    asker = nouveau ?? popupAsker;
}

export interface MovementApi {
    registerMovement(systemId: string, entry: MovementEntries): void;
}

export const movementApi: MovementApi = {
    registerMovement: (systemId, entry) => movementRegistry.register(systemId, entry),
};

/** À `init` : pose l'API sur le module. */
export function exposeMovementApi(): void {
    const module = game.modules?.get(MODULE_ID) as unknown as { api?: Record<string, unknown> } | undefined;
    if (module) module.api = { ...(module.api ?? {}), ...movementApi };
}

/** À `ready` : invite les autres modules à enregistrer leurs actions. */
export function callRegisterMovementHook(): void {
    (Hooks.callAll as (hook: string, ...args: unknown[]) => boolean)(REGISTER_MOVEMENT_HOOK, movementApi);
}
