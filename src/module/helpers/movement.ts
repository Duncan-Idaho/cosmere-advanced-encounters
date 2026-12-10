import { CosmereActor, CosmereItem } from "@src/declarations/cosmere-rpg/documents";
import { MovementType } from "@src/declarations/cosmere-rpg/types/cosmere";
import { AdvancedCosmereCombatant } from "../documents/combatant";
import { MODULE_ID } from "../constants";
import { applyMovement } from "../movement/engine";
import { getMovementAsker, movementRegistry } from "../movement";

export interface QueuedMoveData {
    moveData: Omit<TokenDocument.MovementData, "user" | "state">;
    combatantId: string;
}

/**
 * Ajoute au budget du combattant le déplacement donné par l'action, seulement si elle figure dans le registre des
 * modules ou dans la liste intégrée (voir `../movement`). Une action absente n'ajoute rien.
 */
export async function applyMovementFromItem(combatant: AdvancedCosmereCombatant, item: CosmereItem, options: CosmereItem.UseOptions = {}){
    //TODO: Reset movement if this item isn't a move item, unless the actor has the mobile feature or equivalent
    const result = await applyMovement(
        movementRegistry,
        { actor: combatant.actor, item, combatant, options },
        MODULE_ID,
        getMovementAsker(),
    );
    if(result){
        console.log(`${MODULE_ID}: ${item.name} adds ${result.feet} feet of ${result.mode} movement`);
    }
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