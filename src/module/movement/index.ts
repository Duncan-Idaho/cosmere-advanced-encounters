import type { MovementAsker } from './engine';
import { popupAsker } from './popup';

let asker: MovementAsker = popupAsker;
/** Demande au joueur un montant variable (popup) ; remplaçable pour les essais. */
export function getMovementAsker(): MovementAsker {
    return asker;
}
export function setMovementAsker(nouveau: MovementAsker | undefined): void {
    asker = nouveau ?? popupAsker;
}
