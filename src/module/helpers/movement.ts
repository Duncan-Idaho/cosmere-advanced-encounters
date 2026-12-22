import { CosmereActor, CosmereItem } from "@src/declarations/cosmere-rpg/documents";
import { MovementType } from "@src/declarations/cosmere-rpg/types/cosmere";
import { AdvancedCosmereCombatant } from "../documents/combatant";
import { MODULE_ID } from "../constants";
import { BudgetMode, effectiveSpeed, startMovement } from "../movement/engine";
import { MovementConditions, movementConditions, NO_CONDITIONS } from "../movement/conditions";
import { getModuleSetting, SETTINGS } from "../settings";
import { standUpPenalty } from "../stand-up";
import { getMovementAsker, movementRegistry } from "../movement";

/** États de l'acteur qui pèsent sur le déplacement ; aucun si le réglage est désactivé. */
export function actorMovementConditions(actor: CosmereActor): MovementConditions {
    return getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS) ? movementConditions(actor.statuses) : NO_CONDITIONS;
}

/** Vitesse de ce combattant dans ce mode, en pieds, après les états ; `null` s'il n'a pas de vitesse dans ce mode. */
export function getSpeed(combatant: AdvancedCosmereCombatant, mode: BudgetMode): number | null {
    return effectiveSpeed(
        { actor: combatant.actor, conditions: () => actorMovementConditions(combatant.actor), speedPenalty: () => standUpPenalty(combatant) },
        mode,
    );
}

export interface QueuedMoveData {
    moveData: Omit<TokenDocument.MovementData, "user" | "state">;
    combatantId: string;
}

/**
 * Ajoute au budget du combattant le déplacement donné par l'action, seulement si elle figure dans le registre des
 * modules ou dans la liste intégrée (voir `../movement`). Une action absente n'ajoute rien.
 * Montant à demander : la popup s'ouvre chez ce client (celui qui a utilisé l'action) et la fonction rend la main sans
 * attendre la réponse, pour que l'action soit décomptée tout de suite.
 */
export async function applyMovementFromItem(combatant: AdvancedCosmereCombatant, item: CosmereItem, options: CosmereItem.UseOptions = {}){
    //TODO: Reset movement if this item isn't a move item, unless the actor has the mobile feature or equivalent
    const movement = startMovement(
        movementRegistry,
        { actor: combatant.actor, item, combatant, options, conditions: () => actorMovementConditions(combatant.actor),
          speedPenalty: () => standUpPenalty(combatant) },
        MODULE_ID,
        getMovementAsker(),
    );
    const done = movement.done.then((result) => {
        if(result){
            console.log(`${MODULE_ID}: ${item.name} adds ${result.feet} feet of ${result.mode} movement`);
        }
    });
    if(movement.asked){
        // Combat terminé ou combattant retiré pendant la popup : rien à ajouter.
        done.catch((error) => console.warn(`${MODULE_ID}: movement of ${item.name} not added`, error));
        return;
    }
    await done;
}

export async function getDefaultMovementItemForType(actor: CosmereActor, movementType: MovementType | "blink"): Promise<CosmereItem | undefined>{
    switch(movementType){
        case MovementType.Walk:
            return (await fromUuid("Compendium.cosmere-rpg-stormlight-handbook.actions.Item.UEGVL0QnZ6UelxxZ")) as CosmereItem;

        case MovementType.Swim:
            return (await fromUuid("Compendium.cosmere-rpg-stormlight-handbook.actions.Item.UEGVL0QnZ6UelxxZ")) as CosmereItem;

        case MovementType.Fly:
            return (await fromUuid("Compendium.cosmere-rpg-stormlight-handbook.actions.Item.UEGVL0QnZ6UelxxZ")) as CosmereItem;

        case "blink":
            return undefined;
    }
}

export async function resetRemainingMovement(combatant: AdvancedCosmereCombatant){
    const defaultRemainingMovementFromLastAction = {
        [MovementType.Walk]: 0,
        [MovementType.Swim]: 0,
        [MovementType.Fly]: 0,
        ['blink']: 0,
    }
    await combatant.setFlag(MODULE_ID, "remainingMovementFromLastAction", defaultRemainingMovementFromLastAction);
}