// Le travail de ce module à chaque étape de tour, dans la file du socle : chez le MJ actif, après les règles du socle (un
// état posé ou retiré à la fin du tour d'avant est réglé), et avant l'étape suivante.
import type { CosmereEnhancedSystemApi, TurnEvent } from '@src/declarations/cosmere-enhanced-system/types';
import { MODULE_ID } from './constants';
import type { AdvancedCosmereCombat } from './documents/combat';
import { getModuleSetting, RefreshCombatantActionsWhenOptions, SETTINGS } from './settings';
import { slowDownBeforeTurn } from './turn-states';

const refreshWhen = () => getModuleSetting<string>(SETTINGS.REFRESH_COMBATANT_ACTIONS_WHEN);
const combatOf = ({ combat }: TurnEvent) => game.combats!.get(combat) as AdvancedCosmereCombat | undefined;

/** Lancement de la rencontre : le Surprised d'une blessure vient d'être activé. Quel que soit le réglage. */
export async function combatStarts(event: TurnEvent): Promise<void> {
    const combat = combatOf(event);
    if (!combat) return;
    await slowDownBeforeTurn(combat.combatants);
    await combat.resetAllCombatantActions();
}

/** Début d'un round : personne n'a joué ; qui a encore un état sans tour rapide passe en tour lent. */
export async function roundStarts(event: TurnEvent): Promise<void> {
    const combat = combatOf(event);
    // Le premier round commence avec la rencontre
    if (!combat || event.round <= 1) return;
    await slowDownBeforeTurn(combat.combatants);
    if (refreshWhen() === RefreshCombatantActionsWhenOptions.roundStart) await combat.resetAllCombatantActions();
}

export async function turnStarts(event: TurnEvent): Promise<void> {
    const combat = combatOf(event);
    const combatant = combat?.combatants.get(event.combatant ?? '');
    if (!combat || !combatant) return;
    await combatant.actionsWritten();
    if (refreshWhen() === RefreshCombatantActionsWhenOptions.turnStart) await combatant.onTurnStart();
    // Les actions réservées ne valent que pour un tour, quel que soit le réglage
    else await combatant.clearReservedActionGroups();
    // Un boss : la frappe réservée à son autre tour se perd aussi
    for (const id of combatant.linkedCombatantIds ?? []) await combat.combatants.get(id)?.dropFreeStrike();
}

/** À `cosmere-enhanced-system.init`. */
export function registerTurnWork({ turns }: CosmereEnhancedSystemApi): void {
    turns.on('combatStart', `${MODULE_ID}.combatStart`, combatStarts);
    turns.on('roundStart', `${MODULE_ID}.roundStart`, roundStarts);
    turns.on('turnStart', `${MODULE_ID}.turnStart`, turnStarts);
}
