// System Imports
import { CosmereItem, CosmereActiveEffect, CosmereActor} from "@system/documents";
import { ActionCostType, AdversaryRole, MovementType, TurnSpeed } from "@system/types/cosmere";
import { HOOKS } from "@system/constants/hooks";

// Module Imports
import { MODULE_ID } from "@module/constants";
import { BasicMoveActionWhenOptions, CheckActionUsabilityOptions, getModuleSetting, RefreshCombatantActionsWhenOptions, SETTINGS } from "@module/settings";
import { UsedAction } from "@module/documents/used-action";
import { AdvancedCosmereCombatant } from "@module/documents/combatant";
import { AdvancedCosmereCombat } from "@module/documents/combat";
import { actorMovementConditions, applyMovementFromItem, getDefaultMovementItemForType, QueuedMoveData, resetRemainingMovement } from "../helpers/movement";
import { CostForCombatant, getCombatantForAction } from "../helpers/combatant";
import { actionRules, triggerChains } from "../action-rules";
import { itemCost, UsageCosts } from "../action-rules/engine";
import { FREE_STRIKE_FILTER, grantsFreeStrike } from "../action-rules/free-strike";
import { movementConditions, reducedSpeed, spendMovement } from "../movement/conditions";
import { penalizedSpeed } from "../movement/engine";
import { endStandUpPenalty, standUpPenalty } from "../stand-up";
import { refillAtTurnStart } from "../empowered";
import { afflictedAtTurnEnd } from "../afflicted";
import { endingSurprisedEffects, endSurprisedTurns, inTurnOrder, isActiveEffect, startSurprisedTurn } from "../surprised";
import { checkUnconsciousAction, slowDownBeforeTurn } from "../turn-states";
import { bindWakeUpButton, offerWakeUp } from "../wake-up";
import { affectedActor, effectArrived, effectLeft, effectToggled, itemArrived, itemLeft, noteTurnEnd } from "../reaction-conditions";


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
        // Unconscious : aucune action sauf deux ; une action déclenchée suit celle qui l'a lancée
        if(eti === undefined && game.combat.getCombatantsByActor(options.actor).length > 0 && !checkUnconsciousAction(options.actor, item)){
            return false;
        }
        const costFor = costForUsage(actionRules.startUsage(item, eti, keepCost), item, eti !== undefined);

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
                            actionCostType: game.i18n.localize(`${MODULE_ID}.actionCostType.${(combatants[0] ? costFor(combatants[0]) : itemCost(item)).type}`),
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
        const costFor = costForUsage(actionRules.takeUsage(item, eti, keepCost), item, eti !== undefined);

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

    // Les états changent les actions et le déplacement : une seule fois, par le MJ actif, une fois l'effet écrit.
    Hooks.on("createActiveEffect", (activeEffect: CosmereActiveEffect) => {
        if(!game.user?.isActiveGM) return;
        effectArrived(activeEffect);
        reduceMovementForEffect(activeEffect);
        slowDownForEffect(activeEffect);
    });
    Hooks.on("updateActiveEffect", (activeEffect, change, options) => {
        if(!game.user?.isActiveGM) return;
        effectToggled(activeEffect, change, options);
        if((change as { disabled?: boolean }).disabled === false){
            reduceMovementForEffect(activeEffect as CosmereActiveEffect);
            slowDownForEffect(activeEffect as CosmereActiveEffect);
        }
    });
    Hooks.on("deleteActiveEffect", (activeEffect, options) => {
        if(game.user?.isActiveGM) effectLeft(activeEffect, options);
    });
    // Un objet ajouté ou retiré apporte ou emporte ses effets sans qu'aucun effet ne soit créé ni supprimé.
    Hooks.on("createItem", (item) => {
        if(!game.user?.isActiveGM) return;
        itemArrived(item);
        for(const effect of (item as any).effects) reduceMovementForEffect(effect);
        if((item as any).parent?.documentName === "Actor") void slowDownBeforeTurn((item as any).parent);
    });

    // Le bouton « Reprendre conscience » du message de fin de tour
    Hooks.on("renderChatMessageHTML", (message, html) => bindWakeUpButton(message, html as HTMLElement));
    Hooks.on("deleteItem", (item, options) => {
        if(game.user?.isActiveGM) itemLeft(item, options);
    });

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

        if(movementData.constrainOptions.ignoreCost){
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

        let moveCost = movementData.passed.cost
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

        if(tokenCombatant.getFlag(MODULE_ID, "remainingMovementFromLastAction")[moveType] < moveCost){
            //TODO: Get movement item from actor sheet or from compendium
            console.log("Not enough remaining movement:");
            console.log((tokenCombatant.getFlag(MODULE_ID, "remainingMovementFromLastAction")[moveType]));
            switch(getModuleSetting(SETTINGS.BASIC_MOVE_ACTION_WHEN)){
                case BasicMoveActionWhenOptions.never:
                    return combatantNotEnoughMovement(tokenCombatant, moveType);

                // case BasicMoveActionWhenOptions.prompt:
                //     //TODO: Create "Use basic movement action" prompt
                //     requeueMoveAfter(tokenCombatant, requeueMoveData, useDefaultMoveAction, tokenCombatant, moveType);
                //     return false;

                case BasicMoveActionWhenOptions.auto:
                    // Vitesse ramenée à 0 : l'action Move ne donnerait rien, on ne la dépense pas.
                    if(hasNoSpeed(tokenCombatant, moveType)){
                        return combatantNotEnoughMovement(tokenCombatant, moveType);
                    }
                    requeueMoveAfter(tokenCombatant, requeueMoveData, useDefaultMoveAction, tokenCombatant, moveType);
                    return false;

                default:
                    return combatantNotEnoughMovement(tokenCombatant, moveType);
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

/** Surprised ou Unconscious reçu avant le tour : tour lent. */
function slowDownForEffect(activeEffect: CosmereActiveEffect){
    if(!game.user?.isActiveGM || !isActiveEffect(activeEffect)) return;
    const actor = affectedActor(activeEffect);
    if(actor) void slowDownBeforeTurn(actor);
}

function reduceMovementForEffect(activeEffect: CosmereActiveEffect){
    if(!game.user?.isActiveGM || !getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS) || !isActiveEffect(activeEffect)){
        return;
    }
    const { halved, noSpeed, immobile } = movementConditions(activeEffect.statuses);
    if(!(halved || noSpeed || immobile)){
        return;
    }
    const actor = affectedActor(activeEffect);
    if(!actor) return;
    // Boss : chaque combattant lié a son budget.
    for(const combat of game.combats!){
        for(const combatant of combat.combatants){
            if(combatant.actor === actor){
                (combatant as AdvancedCosmereCombatant).applyConditionsToMovement();
            }
        }
    }
}

function hasNoSpeed(combatant: AdvancedCosmereCombatant, moveType: MovementType | "blink"): boolean {
    const actor = combatant.actor;
    const rate = (actor.system.movement as any)?.[moveType]?.rate?.value;
    return typeof rate === "number" && reducedSpeed(penalizedSpeed(rate, standUpPenalty(combatant)), actorMovementConditions(actor)) === 0;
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
            let moveOptions: TokenDocument.MoveOptions = {
                    method: movementData.method,
                    autoRotate: movementData.autoRotate,
                    showRuler: movementData.showRuler,
                    constrainOptions: {
                        ignoreWalls: movementData.constrainOptions.ignoreWalls,
                        ignoreCost: true,
                    },
                    ...movementData.updateOptions
            }
            await combatant.token?.move(movementData.passed.waypoints, moveOptions);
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
    await applyMovementFromItem(combatant, cosmereItem, options);
    let usedAction = new UsedAction(1, cosmereItem.name);
    await combatant.useFreeAction(usedAction);
}

async function handleSpecialAction(combatant: AdvancedCosmereCombatant, cosmereItem: CosmereItem, options: CosmereItem.UseOptions){
    await applyMovementFromItem(combatant, cosmereItem, options);
    let usedAction = new UsedAction(1, cosmereItem.name);
    await combatant.useSpecialAction(usedAction);
}

async function handleReaction(combatant: AdvancedCosmereCombatant, cosmereItem: CosmereItem, options: CosmereItem.UseOptions, cost: number){
    await applyMovementFromItem(combatant, cosmereItem, options);
    const reaction = new UsedAction(cost, cosmereItem.name, undefined, cosmereItem);
    reaction.triggered = (options as TriggerOptions)._eti !== undefined;
    if(reaction.triggered && cost === 0) reaction.included = true;
    await combatant.useReaction(reaction);
}

async function handleUseAction(combatant: AdvancedCosmereCombatant, cosmereItem: CosmereItem, options: CosmereItem.UseOptions, cost: number){
    await applyMovementFromItem(combatant, cosmereItem, options);
    let usedAction = new UsedAction(cost, cosmereItem.name, undefined, cosmereItem);
    usedAction.triggered = (options as TriggerOptions)._eti !== undefined;
    if(usedAction.triggered && cost === 0) usedAction.included = true;
    await combatant.useAction(usedAction);
}

// If a combatant is updated with a new turnSpeed, update actionsOnTurn accordingly
// Hooks.on("preUpdateCombatant", (
//     combatant : AdvancedCosmereCombatant,
//     change : Combatant.UpdateData
// ) => {
//     if(foundry.utils.hasProperty(change, `flags.cosmere-rpg.turnSpeed`)){
//         combatant.onCombatantTurnSpeedChange();
//     }
//     return true;
// });

Hooks.on("combatTurnChange", async (
    combat: AdvancedCosmereCombat,
    prior: Combat.HistoryData,
    current: Combat.HistoryData
) => {
    if(!game.user?.isActiveGM){
        return;
    }
    // Lus tout de suite : le cœur réutilise ces objets au changement suivant
    const currentId = current.combatantId ?? null;
    const turnStarts = prior?.combatantId !== currentId || prior?.round !== current.round;

    const endedCombatant = turnStarts && prior?.combatantId ? combat.combatants.get(prior.combatantId) : undefined;
    const ended = endedCombatant?.actor;
    if(ended) noteTurnEnd(ended);
    // Un personnage Unconscious peut reprendre conscience à la fin de son tour
    const wakeUpOffered = endedCombatant ? offerWakeUp(endedCombatant) : undefined;
    // Les dégâts d'Afflicted tombent à la fin du tour, avant que le suivant ne commence
    const afflicted = endedCombatant ? afflictedAtTurnEnd(endedCombatant) : undefined;

    const ending = endingSurprisedEffects(combat, currentId);
    const removed = inTurnOrder(() => endSurprisedTurns(combat, currentId));
    const combatant = currentId ? combat.combatants.get(currentId) : undefined;
    if(!combatant){
        await Promise.all([removed, afflicted, wakeUpOffered]);
        return;
    }
    const noted = turnStarts ? startSurprisedTurn(combatant, ending) : undefined;

    // La remise à zéro part sans attendre : un module qui écoute ce hook ensuite doit passer après elle
    const refreshed = getModuleSetting(SETTINGS.REFRESH_COMBATANT_ACTIONS_WHEN) == RefreshCombatantActionsWhenOptions.turnStart
        ? combatant.onTurnStart(ending)
        // Les actions réservées ne valent que pour un tour, quel que soit le réglage
        : combatant.clearReservedActionGroups();

    // Un boss : la frappe réservée à son autre tour se perd aussi
    const dropped = turnStarts
        ? Promise.all((combatant.linkedCombatantIds ?? []).map((id) => combat.combatants.get(id)?.dropFreeStrike()))
        : undefined;
    const stoodUp = turnStarts ? endStandUpPenalty(combatant) : undefined;
    const empowered = turnStarts ? refillAtTurnStart(combatant) : undefined;

    await Promise.all([removed, noted, refreshed, dropped, stoodUp, empowered, afflicted, wakeUpOffered]);
});
