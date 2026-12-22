import { AdvancedCosmereCombatant } from "@module/documents/combatant";
import { CosmereActor, CosmereItem } from "@system/documents";
import { ActionCostType, AdversaryRole, TurnSpeed } from "@system/types/cosmere";
import { MODULE_ID } from "../constants";
import { ActionCost } from "../action-rules/engine";

/** Coût effectif de l'usage en cours pour un combattant. */
export type CostForCombatant = (combatant: AdvancedCosmereCombatant) => ActionCost;

export async function getCombatantForAction(actor: CosmereActor, item: CosmereItem, costFor: CostForCombatant, triggered = false): Promise<AdvancedCosmereCombatant | undefined>{
    if(!game.combat){
        return undefined;
    }
    var combatant = game.combat.combatant;
    var actorCombatants = game.combat.getCombatantsByActor(actor)!;
    // Une frappe réservée se prend là où elle est, sans demander le tour d'un boss
    const holder = actorCombatants.find((c) => c.holdsFreeStrike(item));
    if(holder) return holder;
    if(combatant && (combatant.actorId === actor.id)){
        return combatant;
    }
    combatant = actorCombatants[0];
    if(!combatant){
        return undefined;
    }


    // In the future, this should probably be based on actorCombatants.length > 1
    var turnSpeed: TurnSpeed | string;
    if(actor.isAdversary()){
        // If this is an action being used by a boss actor without it being that boss's turn,
        // we need to prompt and see which turn this action should be used from.
        if(actor.system.role === AdversaryRole.Boss){
            if(costFor(combatant).type != ActionCostType.Reaction){
                // TODO: Add a setting to automatically use off-turn if off-turn
                turnSpeed = await promptBossSpeed(actorCombatants, item, costFor, triggered);
                if(turnSpeed == "offTurn"){
                    // Always allow using actions off-turn
                    return undefined;
                }
                else{
                    combatant = actorCombatants.find((filterCombatant) => {return filterCombatant.turnSpeed == turnSpeed})!;
                }
            }
        }
    }
    return combatant;
}

async function promptBossSpeed(combatants: AdvancedCosmereCombatant[], item: CosmereItem, costFor: CostForCombatant, triggered: boolean): Promise<TurnSpeed | "offTurn">{
    var buttons = [];
    if(combatants[0].actor.system.resources.foc.value > 0){
        buttons.push(
            {
                label: `${MODULE_ID}.prompts.bossTurnSpeedSelect.offTurn`,
                action: "offTurn",
            });
    }
    for(const combatant of combatants){
        if(combatant.canUseItem(item, costFor(combatant), triggered)){
            let newButton =
            {
                label: `${MODULE_ID}.prompts.bossTurnSpeedSelect.${combatant.turnSpeed}`,
                action: combatant.turnSpeed,
            }
            buttons.push(newButton);
        }
    }
    if(buttons.length == 1){
        return buttons[0].action as TurnSpeed | "offTurn";
    }

    let bossSpeed = await foundry.applications.api.DialogV2.wait({
        window: { title: game.i18n?.format(`${MODULE_ID}.prompts.bossTurnSpeedSelect.content`) },
        content: `<p>${game.i18n?.format(`${MODULE_ID}.prompts.bossTurnSpeedSelect.content`)}</p>`,
        // This example does not use i18n strings for the button labels,
        // but they are automatically localized.
        buttons: buttons
    }) as TurnSpeed | "offTurn";
    return bossSpeed;
}