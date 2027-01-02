// System Imports
import { CosmereItem } from "@system/documents";
import { ActionCostType, MovementType } from "@system/types/cosmere";
import { HOOKS } from "@system/constants/hooks";

// Module Imports
import { MODULE_ID } from "@module/constants";
import { BasicMoveActionWhenOptions, CheckActionUsabilityOptions, getModuleSetting, SETTINGS } from "@module/settings";
import { UsedAction } from "@module/documents/used-action";
import { AdvancedCosmereCombatant } from "@module/documents/combatant";
import { applyMovementFromItem, getDefaultMovementItemForType, QueuedMoveData, resetRemainingMovement } from "../helpers/movement";
import { CostForCombatant, getCombatantForAction } from "../helpers/combatant";
import { actionRules, triggerChains } from "../action-rules";
import { UsageCosts } from "../action-rules/engine";
import { FREE_STRIKE_FILTER, grantsFreeStrike } from "../action-rules/free-strike";
import { spendMovement } from "../movement/conditions";
import { isFreeMove, moveAgainOptions, wholeCost, wholePath } from "../movement/requeue";
import { getSpeed } from "../movement/speed";
import { onStateChange } from "../state-changes";
import { baseCost, ENHANCED_SYSTEM } from "../enhanced-system";
import { checkForbiddenAction } from "../turn-states";


export function activateCombatantHooks(){
    console.log(`${MODULE_ID}: Registering combatant hooks`);

    // Before an actor uses an item, register that usage in the combatant actions tracker
    Hooks.on(HOOKS.PRE_USE_ITEM, (
        item: CosmereItem,
        options: CosmereItem.UseOptions
    ) => {
        if(!(getModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT) && game.combat?.started)){
            return true;
        }
        // Le coût est calculé ici, une fois ; le décompte (USE_ITEM) reprend le même
        const { eti, keepCost } = triggerOf(options);
        // Interdite par un état ; une action déclenchée suit celle qui l'a lancée
        if(eti === undefined && game.combat.getCombatantsByActor(options.actor).length > 0 && !checkForbiddenAction(options.actor, item)){
            return false;
        }
        // Pris maintenant : l'usage pose l'effet maintenu, qui change le coût que dit le catalogue
        const base = baseCost(item);
        const costFor = costForUsage(actionRules.startUsage(item, eti, keepCost, base), item, eti !== undefined);

        // Check the settings for what level of control the module has over using actions
        let checkActionUsability = getModuleSetting(SETTINGS.CHECK_ACTION_USABILITY);


        if(game.combat.combatant && (game.combat.combatant?.actorId === options.actor.id)){
            // Un boss : la frappe réservée peut être à son autre tour
            let combatant = game.combat.getCombatantsByActor(options.actor).find((c) => c.holdsFreeStrike(item)) ?? game.combat.combatant;
            if(!combatant?.canUseItem(item, costFor(combatant), eti !== undefined)){
                if((game.i18n) && (options.actor)){
                    ui.notifications?.warn(
                        game.i18n?.format(`${MODULE_ID}.warning.notEnoughActionType`, {
                            actor: options.actor.name,
                            actionCostType: game.i18n.localize(`${MODULE_ID}.actionCostType.${costFor(combatant).type}`),
                            actionName: item.name
                        }),
                    );
                }

                if(checkActionUsability == CheckActionUsabilityOptions.block){
                    return false;
                }
            }
            else{
                return true;
            }
        }

        let combatants = game.combat.getCombatantsByActor(options.actor);
        // Une action déclenchée qui ne coûte rien n'avertit ni ne bloque, même pour un acteur hors du combat
        if(!keepCost && combatants.length == 0) return true;

        if(checkActionUsability == CheckActionUsabilityOptions.warn || checkActionUsability == CheckActionUsabilityOptions.block){
            // Get all relevant combatant actions information
            // If any of the combatants for this actor have enough actions, return true
            if(combatants.some((combatant) => {return combatant.canUseItem(item, costFor(combatant), eti !== undefined)})){
                return true;
            }
            else if(options.actor.isBoss && options.actor?.system.resources.foc.value > 0){
                //If this is a boss actor, and we have some focus left, we should return true
                return true;
            }
            else{
                if((game.i18n) && (options.actor)){
                    ui.notifications?.warn(
                        game.i18n?.format(`${MODULE_ID}.warning.notEnoughActionType`, {
                            actor: options.actor.name,
                            actionCostType: game.i18n.localize(`${MODULE_ID}.actionCostType.${(combatants[0] ? costFor(combatants[0]) : base).type}`),
                            actionName: item.name
                        }),
                    );
                }

                if(checkActionUsability == CheckActionUsabilityOptions.block){
                    return false;
                }
            }
        }
        return true;
    });

    Hooks.on(HOOKS.USE_ITEM, async (
        item: CosmereItem,
        options: CosmereItem.UseOptions
    ) => {
        if(!(getModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT) && game.combat?.started)){
            return;
        }
        const { eti, keepCost } = triggerOf(options);
        const costFor = costForUsage(actionRules.takeUsage(item, eti, keepCost, baseCost(item)), item, eti !== undefined);

        // Tout ce qui suit jusqu'au premier `await` passe avant que le système ne lise les options (`_eti`) pour
        // déclencher l'action suivante.
        let chain = eti === undefined ? undefined : triggerChains.get(eti);
        if(chain && !chain.record(item.uuid)){
            // Une action qui se rappelle en boucle n'est inscrite qu'une fois
            return;
        }
        if(eti === undefined){
            const id = triggerChains.start(item);
            (options as TriggerOptions)._eti = id;
            chain = triggerChains.get(id)!;
        }

        // Une action déclenchée suit le combattant choisi pour la première, sans redemander le tour d'un boss
        const shared = eti !== undefined && chain?.combatant?.actorId === options.actor.id ? chain?.combatant : undefined;
        const chosen = shared?.chosen ?? getCombatantForAction(options.actor, item, costFor, eti !== undefined);
        if(eti === undefined) chain!.combatant = { actorId: options.actor.id!, chosen };

        var combatant: AdvancedCosmereCombatant | undefined = await chosen;
        if(!combatant){
            //TODO: Track off-turn action usages by bosses and such better
            return;
        }

        const cost = costFor(combatant);
        switch(cost.type){
            case ActionCostType.Action:
                handleUseAction(combatant, item, options, cost.value!);
                break;
            case ActionCostType.FreeAction:
                handleFreeAction(combatant, item, options);
                break;
            case ActionCostType.Reaction:
                await handleReaction(combatant, item, options, cost.value!);
                break;
            case ActionCostType.Special:
                handleSpecialAction(combatant, item, options);
                break;
            default:
                break;
        }
        // Après le décompte de la réaction : la frappe qui suit est payée par elle
        if(grantsFreeStrike(item)) await combatant.addReservedActionGroup(item.name, 1, FREE_STRIKE_FILTER);
        return;

    });

    // Un état arrive ou s'en va, par n'importe quelle voie (fiche, palette, objet, macro…)
    (Hooks.on as any)(`${ENHANCED_SYSTEM}.stateChange`, onStateChange);

    //TODO: This should probably be done by overriding the token document, not by a hook.
    Hooks.on("preMoveToken", (token: TokenDocument, movementData: TokenDocument.MovementOperation, options: TokenDocument.Database.UpdateOptions) => {
        console.log("Running preMoveToken");
        console.log("Token:");
        console.log(token);
        console.log("movementData:");
        console.log(movementData);
        if(!game.combat || !game.combat.active){
            return true;
        }

        if(movementData.constrainOptions.ignoreCost || isFreeMove(options)){
            return true;
        }

        // Un déplacement annulé (`revertRecordedMovement`) n'est ni débité, ni refusé faute de budget. Son coût n'est
        // pas rendu ici : c'est à celui qui annule de le faire (sinon il serait rendu deux fois).
        if(movementData.method === "undo"){
            return true;
        }

        if(!token.actor) return true;
        var tokenCombatant: AdvancedCosmereCombatant | undefined;
        if(game.combat.combatant && (game.combat.combatant?.actorId === token.actor.id)){
            tokenCombatant = game.combat.combatant;
        }
        else{
            // If it's not this combatant's turn, for now, just let the combatant move freely
            return true;
        }
        console.log("tokenCombatant");
        console.log(tokenCombatant);

        // Foundry coupe un déplacement en tronçons et repasse ici pour chacun : le budget doit couvrir tout le reste du
        // trajet, seul le tronçon fait est débité.
        let moveCost = movementData.passed.cost
        const tripCost = wholeCost(movementData);
        // Laisser ce tronçon sans le compter ne dirait rien des suivants, comptés s'ils rentrent dans le budget : le
        // trajet entier est alors relancé libre (ou refusé entier).
        const unaffordable = () => {
            if(movementData.pending.waypoints.length === 0){
                return combatantNotEnoughMovement(tokenCombatant!, moveType);
            }
            requeueMoveAfter(tokenCombatant!, requeueMoveData, () => false);
            return false;
        };
        let moveType = token.movementAction as MovementType | "blink";
        console.log("moveCost");
        console.log(moveCost);
        console.log("moveType");
        console.log(moveType);
        let initialRemainingMovementFromLastAction = (tokenCombatant.getFlag(MODULE_ID, "remainingMovementFromLastAction"));
        let requeueMoveData: Omit<TokenDocument.MovementData, "user" | "state"> = {
            updateOptions: options,
            ...movementData
        }
        if(!initialRemainingMovementFromLastAction){
            requeueMoveAfter(tokenCombatant, requeueMoveData, resetRemainingMovement, tokenCombatant);
        }

        if(tokenCombatant.getFlag(MODULE_ID, "remainingMovementFromLastAction")[moveType] < tripCost){
            //TODO: Get movement item from actor sheet or from compendium
            console.log("Not enough remaining movement:");
            console.log((tokenCombatant.getFlag(MODULE_ID, "remainingMovementFromLastAction")[moveType]));
            switch(getModuleSetting(SETTINGS.BASIC_MOVE_ACTION_WHEN)){
                case BasicMoveActionWhenOptions.never:
                    return unaffordable();

                // case BasicMoveActionWhenOptions.prompt:
                //     //TODO: Create "Use basic movement action" prompt
                //     requeueMoveAfter(tokenCombatant, requeueMoveData, useDefaultMoveAction, tokenCombatant, moveType);
                //     return false;

                case BasicMoveActionWhenOptions.auto:
                    // Vitesse ramenée à 0 : l'action Move ne donnerait rien, on ne la dépense pas.
                    if(getSpeed(tokenCombatant, moveType) === 0){
                        return unaffordable();
                    }
                    requeueMoveAfter(tokenCombatant, requeueMoveData, useDefaultMoveAction, tokenCombatant, moveType);
                    return false;

                default:
                    return unaffordable();
            }
        }

        const { budget, shares } = spendMovement(
            tokenCombatant.getFlag(MODULE_ID, "remainingMovementFromLastAction"),
            tokenCombatant.getFlag(MODULE_ID, "movementShares"),
            moveType,
            moveCost,
        );
        tokenCombatant.update({ flags: { [MODULE_ID]: { remainingMovementFromLastAction: budget, movementShares: shares } } } as Combatant.UpdateData);
        return true;
    });
}

function combatantNotEnoughMovement(combatant: AdvancedCosmereCombatant, moveType: MovementType | "blink"){
    if(game.i18n){
        ui.notifications?.warn(
            game.i18n.format(`${MODULE_ID}.warning.notEnoughMovementType`, {
                actor: combatant.actor.name,
                moveType: game.i18n.localize(`${MODULE_ID}.movementType.${moveType}`)
            })
        );
    }
    if(getModuleSetting(SETTINGS.BLOCK_MOVE_WITHOUT_ACTION)){
        return false;
    }
    return true;
}

async function useDefaultMoveAction(combatant: AdvancedCosmereCombatant, moveType: MovementType | "blink"){
    console.log("Attempting using default move action");
    let moveActionItem = await getDefaultMovementItemForType(combatant.actor, moveType);
    console.log("Found move action item: ");
    console.log(moveActionItem);
    if(moveActionItem && combatant.canUseItem(moveActionItem)){
        console.log("attempting to use move action:");
        console.log(moveActionItem);
        await combatant.actor.useItem(moveActionItem);
        return true;
    }
    return false;
}

async function requeueMoveAfter(combatant: AdvancedCosmereCombatant, movementData: Omit<TokenDocument.MovementData, "user" | "state">, fn: Function, ...args: any[]){
    console.log("Checking if move should be requeued");
    if((await fn(...args)) !== false){
        console.log("Requeueing move");
        let newQueuedMoveData: QueuedMoveData = {
            moveData: movementData,
            combatantId: combatant.id!
        }
        globalThis.queuedMoveData = newQueuedMoveData;
    }
    else{
        console.log("Cancelling or finalizing move");
        let moveType = combatant.token?.movementAction as MovementType | "blink";
        if(combatantNotEnoughMovement(combatant, moveType)){
            // If this returns true, we should reattempt the move with ignore cost on
            await combatant.token?.move(wholePath(movementData), moveAgainOptions(movementData, { free: true }));
        }
    }
}

/** Options passées par le système aux actions déclenchées. */
type TriggerOptions = CosmereItem.UseOptions & { _eti?: string };

/** Chaîne d'une action déclenchée, et si elle garde son coût (voir `../action-rules/triggered-paid-list`). */
function triggerOf(options: CosmereItem.UseOptions): { eti?: string; keepCost: boolean }{
    const eti = (options as TriggerOptions)._eti;
    return { eti, keepCost: eti === undefined || !!triggerChains.get(eti)?.paid };
}

function costForUsage(usage: UsageCosts, item: CosmereItem, triggered: boolean): CostForCombatant{
    return (combatant) => usage.for({ item, actor: combatant.actor, combatant, triggered });
}

async function handleFreeAction(combatant: AdvancedCosmereCombatant, cosmereItem: CosmereItem, options: CosmereItem.UseOptions){
    await applyMovementFromItem(combatant, cosmereItem);
    let usedAction = new UsedAction(1, cosmereItem.name);
    await combatant.useFreeAction(usedAction);
}

async function handleSpecialAction(combatant: AdvancedCosmereCombatant, cosmereItem: CosmereItem, options: CosmereItem.UseOptions){
    await applyMovementFromItem(combatant, cosmereItem);
    let usedAction = new UsedAction(1, cosmereItem.name);
    await combatant.useSpecialAction(usedAction);
}

async function handleReaction(combatant: AdvancedCosmereCombatant, cosmereItem: CosmereItem, options: CosmereItem.UseOptions, cost: number){
    await applyMovementFromItem(combatant, cosmereItem);
    const reaction = new UsedAction(cost, cosmereItem.name, undefined, cosmereItem);
    reaction.triggered = (options as TriggerOptions)._eti !== undefined;
    if(reaction.triggered && cost === 0) reaction.included = true;
    await combatant.useReaction(reaction);
}

async function handleUseAction(combatant: AdvancedCosmereCombatant, cosmereItem: CosmereItem, options: CosmereItem.UseOptions, cost: number){
    let usedAction = new UsedAction(cost, cosmereItem.name, undefined, cosmereItem);
    usedAction.triggered = (options as TriggerOptions)._eti !== undefined;
    if(usedAction.triggered && cost === 0) usedAction.included = true;
    // Le décompte d'abord : le budget relance le déplacement en attente, qui prendrait sinon un second Move avec la même
    // action.
    await combatant.useAction(usedAction);
    await applyMovementFromItem(combatant, cosmereItem);
}
