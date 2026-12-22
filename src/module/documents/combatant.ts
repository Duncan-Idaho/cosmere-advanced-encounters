import { ActionCostType, AdversaryRole, MovementType, Status, TurnSpeed } from '@system/types/cosmere';

// Documents
import { CosmereActor, CosmereItem } from '@system/documents';

// Constants

import { AnyMutableObject } from '@league-of-foundry-developers/foundry-vtt-types/utils';
import { MODULE_ID, SYSTEM_ID } from '@module/constants';
import { ActionGroup, indexOfUsedAction, UsedAction } from './used-action';
import { actionRules } from '../action-rules';
import { FREE_STRIKE_FILTER, isFreeStrike, isPendingFreeStrike } from '../action-rules/free-strike';
import { ActionCost, chooseGroup } from '../action-rules/engine';
import { getModuleSetting, SETTINGS } from '../settings';
import { applyConditions } from '../movement/conditions';
import { actorMovementConditions } from '../helpers/movement';
import { isSurpriseEnding, SURPRISED_AT_TURN_START } from '../surprised';
import { allowFastTurn } from '../turn-states';
import { TEST_HOOKS } from '../tests/helpers/test-hooks';

let _schema:
    | foundry.data.fields.SchemaField<AdvancedCosmereCombatant.Schema>
    | undefined;

export class AdvancedCosmereCombatant extends Combatant {
    //#region System
    public static defineSchema() {
        const schema = super.defineSchema() as AdvancedCosmereCombatant.Schema &
            Partial<Pick<Combatant.Schema, 'initiative'>>;
        // Remove the initiative field from the schema as we handle it using a getter
        delete schema.initiative;
        return schema as Combatant.Schema;
    }

    public static get schema() {
        if (!_schema) {
            _schema = new foundry.data.fields.SchemaField(this.defineSchema());
        }
        return _schema as foundry.data.fields.SchemaField<Combatant.Schema>;
    }

    protected static override async _preUpdateOperation(
        documents: Combatant.Implementation[],
        operation: AdvancedCosmereCombatant.Database.Update,
        user: User.Implementation,
    ): Promise<boolean | void> {
        const newChanges: Combatant.UpdateData[] = [];

        // These are a set of keys the system wants never to be propagated between combatant turns
        let noPropagateKeys = [
            `system`,
            `flags.${SYSTEM_ID}`,
            `flags.${MODULE_ID}.actionsAvailableGroups`,
            `flags.${MODULE_ID}.actionsUsed`,
            `flags.${MODULE_ID}.freeActionsUsed`,
            `flags.${MODULE_ID}.specialActionsUsed`,
            `flags.${MODULE_ID}.remainingMovementFromLastAction`,
            `flags.${MODULE_ID}.movementShares`,
            `flags.${MODULE_ID}.${SURPRISED_AT_TURN_START}`
        ];
        if (operation.noPropagateKeys) {
            // If the operation had instructions to ignore any more keys of the update, add those here
            noPropagateKeys = noPropagateKeys.concat(operation.noPropagateKeys);
        }
        for (const update of operation.updates) {
            if (!update._id) {
                // This changed document for some reason doesn't have an ID, ignore it.
                continue;
            }
            const changedCombatant: AdvancedCosmereCombatant = documents.find(
                (combatant) => {
                    return combatant.id === update._id;
                },
            )!;
            if (!changedCombatant.linkedCombatantIds) {
                // This combatant has no duplicate combatants, continue
                continue;
            }
            for (const linkedCombatantId of changedCombatant.linkedCombatantIds) {
                // Clone the update data and change the id property to point to the linked combatant
                const linkedCombatantUpdate = foundry.utils.deepClone(
                    update,
                ) as AnyMutableObject;
                linkedCombatantUpdate._id = linkedCombatantId;
                for (const key of noPropagateKeys) {
                    if(foundry.utils.deleteProperty(linkedCombatantUpdate, key)){
                        // We deleted the property, now let's iterate through and see if the parents are empty, and delete those
                        let lastKeyPeriodIndex = key.lastIndexOf('.');
                        let parentKey = key.slice(0, lastKeyPeriodIndex);
                        let parentKeyEmpty = true;
                        while(lastKeyPeriodIndex !== -1 && parentKeyEmpty) {
                            // console.log(`Checking if parent key ${parentKey} is empty`);
                            // console.log(foundry.utils.getProperty(linkedCombatantUpdate, parentKey));
                            //@ts-ignore
                            if(Object.keys(foundry.utils.getProperty(linkedCombatantUpdate, parentKey)).length == 0){
                                // console.log("Empty");
                                foundry.utils.deleteProperty(linkedCombatantUpdate, parentKey);
                                parentKeyEmpty = true;
                                lastKeyPeriodIndex = parentKey.lastIndexOf('.');
                                parentKey = parentKey.slice(0, lastKeyPeriodIndex);
                            }
                            else{
                                // console.log("Not empty");
                                parentKeyEmpty = false;
                            }
                        }
                    }
                }

                // Check to make sure this update contains useful information
                for (const key of Object.keys(linkedCombatantUpdate)) {
                    if (key !== '_id' && key !== '_stats') {
                        // If the update has a key other than the _id property or the _stats property, this update contains useful data
                        // TODO: Check to make sure this is a non-empty object?
                        documents.push(
                            changedCombatant.parent.getEmbeddedDocument(
                                'Combatant',
                                linkedCombatantId,
                                { strict: true },
                            )!,
                        );
                        newChanges.push(linkedCombatantUpdate);
                        break;
                    }
                }
            }
        }
        for (const newChange of newChanges) {
            operation.updates.push(newChange);
        }

        return Promise.resolve(true);
    }

    /* --- Accessors --- */

    override get actor(): CosmereActor {
        return super.actor!;
    }

    public get isBoss(): boolean {
        return (
            this.actor.isAdversary() &&
            this.actor.system.role === AdversaryRole.Boss
        );
    }

    public get initiative(): number {
        const spd = this.actor.system.attributes.spd;
        let initiative = spd.value + spd.bonus;
        if (this.actor.isCharacter()) initiative += 500;
        if (this.turnSpeed === TurnSpeed.Fast) initiative += 1000;
        return initiative;
    }

    public get turnSpeed(): TurnSpeed {
        return this.getFlag(SYSTEM_ID, 'turnSpeed') ?? TurnSpeed.Slow;
    }

    public get activated(): boolean {
        return this.getFlag(SYSTEM_ID, 'activated') ?? false;
    }

    public get linkedCombatantIds(): string[] | undefined {
        return this.getFlag(MODULE_ID, 'linkedCombatantIds') ?? undefined;
    }

    /* --- Life cycle --- */

    public override rollInitiative(): Promise<this> {
        // Initiative is static and does not require rolling
        return Promise.resolve(this);
    }

    /* --- System functions --- */

    /**
     * Utility function to flip the combatants current turn speed between slow and fast. It then updates initiative to force an update of the combat-tracker ui
     */
    public async toggleTurnSpeed() {
        const newSpeed =
            this.turnSpeed === TurnSpeed.Slow ? TurnSpeed.Fast : TurnSpeed.Slow;
        // Surprised, Unconscious : averti, et refusé si le MJ l'a réglé ainsi
        if (newSpeed === TurnSpeed.Fast && !allowFastTurn(this)) return;
        await this.setTurnSpeed(newSpeed);
    }

    /** Fixe la vitesse du tour, sans avertissement, et ajuste les actions de base. */
    public async setTurnSpeed(speed: TurnSpeed) {
        if (this.turnSpeed === speed) return;
        await this.update({
            flags: {
                [SYSTEM_ID]: {
                    'turnSpeed': speed
                }
            }
        }, {turnEvents: false})
        await this.setMaxBaseActions();
    }

    public async markActivated() {
        await this.setFlag(SYSTEM_ID, 'activated', true);
    }

    public async resetActivation() {
        await this.update({
            flags: {
                [SYSTEM_ID]: {
                    activated: false,
                },
            },
        });
    }
    //#endregion

    //#region Module

    private _localActionsAvailableGroups?: ActionGroup[];
    private _localReactionsAvailable?: ActionGroup[];
    private _localActionsUsed?: UsedAction[];
    private _localReactionsUsed?: UsedAction[];
    private _localFreeActionsUsed?: UsedAction[];
    private _localSpecialActionsUsed?: UsedAction[];
    private _pendingActionsUpdate?: Promise<unknown>;
    /** Écritures d'actions pas encore revenues. */
    private _pendingActionsWrites?: number;
    private _localRemainingMovementFromLastAction?: Record<MovementType | "blink", number>;

    //#region GetSet

    //#region Get
    public get actionsAvailableGroups(): ActionGroup[] {
        if(!this._localActionsAvailableGroups){
            let flagData = this.getFlag(MODULE_ID, 'actionsAvailableGroups');
            if(flagData && Symbol.iterator in flagData){
                this._localActionsAvailableGroups = ActionGroup.DeserializeArray(flagData);
            }
            else{
                this._localActionsAvailableGroups = []
            }
        }
        return this._localActionsAvailableGroups;
    }

    public get reactionsAvailable(): ActionGroup[] {
        if(!this._localReactionsAvailable){
            let flagData = this.getFlag(MODULE_ID, 'reactionsAvailable')
            if(flagData && Symbol.iterator in flagData){
                this._localReactionsAvailable = ActionGroup.DeserializeArray(flagData);
            }
            else{
                this._localReactionsAvailable = []
            }
        }
        return this._localReactionsAvailable;
    }

    public get actionsUsed(): UsedAction[] {
        if(!this._localActionsUsed){
            let flagData = this.getFlag(MODULE_ID, 'actionsUsed');
            if(flagData && Symbol.iterator in flagData){
                this._localActionsUsed = UsedAction.DeserializeArray(flagData);
            }
            else{
                this._localActionsUsed = []
            }
        }
        return this._localActionsUsed;
    }

    public get reactionsUsed(): UsedAction[] {
        if(!this._localReactionsUsed){
            let flagData = this.getFlag(MODULE_ID, 'reactionsUsed');
            if(flagData && Symbol.iterator in flagData){
                this._localReactionsUsed = UsedAction.DeserializeArray(flagData);
            }
            else{
                this._localReactionsUsed = []
            }
        }
        return this._localReactionsUsed;
    }

    public get freeActionsUsed(): UsedAction[] {
        if(!this._localFreeActionsUsed){
            let flagData = this.getFlag(MODULE_ID, 'freeActionsUsed');
            if(flagData && Symbol.iterator in flagData){
                this._localFreeActionsUsed = UsedAction.DeserializeArray(flagData);
            }
            else{
                this._localFreeActionsUsed = []
            }
        }
        return this._localFreeActionsUsed;
    }

    public get specialActionsUsed(): UsedAction[] {
        if(!this._localSpecialActionsUsed){
            let flagData = this.getFlag(MODULE_ID, 'specialActionsUsed');
            if(flagData && Symbol.iterator in flagData){
                this._localSpecialActionsUsed = UsedAction.DeserializeArray(flagData);
            }
            else{
                this._localSpecialActionsUsed = []
            }
        }
        return this._localSpecialActionsUsed;
    }

    public async pullActionsFromFlags() {
        // Une écriture plus récente est en route : l'état local est en avance, son retour le rechargera.
        if((this._pendingActionsWrites ?? 0) <= 1) this.readActionsFromFlags();
        if(useTestHooks){
            Hooks.callAll(TEST_HOOKS.PULL_ACTIONS, this.id!);
        }
    }

    private readActionsFromFlags() {
        this._localActionsAvailableGroups = ActionGroup.DeserializeArray(this.getFlag(MODULE_ID, 'actionsAvailableGroups'));
        this._localReactionsAvailable = ActionGroup.DeserializeArray(this.getFlag(MODULE_ID, 'reactionsAvailable'));
        this._localActionsUsed = UsedAction.DeserializeArray(this.getFlag(MODULE_ID, 'actionsUsed'));
        this._localReactionsUsed = UsedAction.DeserializeArray(this.getFlag(MODULE_ID, 'reactionsUsed'));
        this._localFreeActionsUsed = UsedAction.DeserializeArray(this.getFlag(MODULE_ID, 'freeActionsUsed'));
        this._localSpecialActionsUsed = UsedAction.DeserializeArray(this.getFlag(MODULE_ID, 'specialActionsUsed'));
        this._localRemainingMovementFromLastAction = this.getFlag(MODULE_ID, "remainingMovementFromLastAction");
    }
    //#endregion Get

    //#region Set

    //TODO: These should *absolutely* not just be public setters with all the nonsense I'm doing here
    public set actionsAvailableGroups(actionsAvailableGroups: ActionGroup[]) {
        this._localActionsAvailableGroups = actionsAvailableGroups;
    }

    public set reactionsAvailable(reactionsAvailable: ActionGroup[]) {
        this._localReactionsAvailable = reactionsAvailable;
    }

    public set actionsUsed(actionsUsed: UsedAction[]) {
        this._localActionsUsed = actionsUsed;
    }

    public set reactionsUsed(reactionsUsed: UsedAction[]) {
        this._localReactionsUsed = reactionsUsed;
    }

    public set freeActionsUsed(freeActionsUsed: UsedAction[]) {
        this._localFreeActionsUsed = freeActionsUsed;
    }

    public set specialActionsUsed(specialActionsUsed: UsedAction[]) {
        this._localSpecialActionsUsed = specialActionsUsed;
    }

    public async sendUpdateFromActions(){
        // Get the diffs of what /actually/ changed
        var updateData: Combatant.UpdateData = {}
        const allPossibleUpdates: Combatant.UpdateData = {
            flags: {
                [MODULE_ID]: {
                    actionsAvailableGroups: ActionGroup.SerializeArray(this.actionsAvailableGroups),
                    actionsUsed: UsedAction.SerializeArray(this.actionsUsed),
                    reactionsAvailable: ActionGroup.SerializeArray(this.reactionsAvailable),
                    reactionsUsed: UsedAction.SerializeArray(this.reactionsUsed),
                    freeActionsUsed: UsedAction.SerializeArray(this.freeActionsUsed),
                    specialActionsUsed: UsedAction.SerializeArray(this.specialActionsUsed),
                    remainingMovementFromLastAction: this._localRemainingMovementFromLastAction
                }
            }
        }
        if(this.flags[MODULE_ID]){
            updateData = foundry.utils.diffObject(this, allPossibleUpdates);
        }
        else{
            updateData = allPossibleUpdates;
        }
        const updateOperation: Combatant.Database.UpdateOperation = {
            turnEvents: false,
            broadcast: true,
        }
        this._pendingActionsWrites = (this._pendingActionsWrites ?? 0) + 1;
        try {
            this._pendingActionsUpdate = this.update(updateData, updateOperation);
            await this._pendingActionsUpdate;
        } finally {
            this._pendingActionsWrites -= 1;
        }
    }
    //#endregion Set

    //#endregion GetSet

    /* --- Public action interfaces ---*/
    //#region CombatantTurnActions_PublicActionInterfaces
    /** `ending` : les effets Surprised que la fin du tour précédent est en train de retirer. */
    public async onTurnStart(ending: Set<string> = new Set()){
        let actionsOnTurn = this.getMaxBaseActionsOnTurn();
        this.actionsAvailableGroups = [new ActionGroup(actionsOnTurn, "base")];
        this.reactionsAvailable = [new ActionGroup(1, "base")];
        this.actionsUsed = [];
        this.reactionsUsed = [];
        this.freeActionsUsed = [];
        this.specialActionsUsed = [];
        this.applyConditionsToActions(ending);
        this._localRemainingMovementFromLastAction = this.getDefaultRemainingMovementFromLastAction();
        await this.sendUpdateFromActions();
    }

    protected applyConditionsToActions(ending: Set<string>){
        // Check the setting, and if we don't apply conditions to actions, return
        if(!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS)){
            return;
        }
        if(this.actor.statuses.has(Status.Stunned)) {
            this.useReaction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Stunned")), "base", false);
            this.useAction(new UsedAction(2, game.i18n?.localize("COSMERE.Status.Stunned")), "base", false);
            return;
        }
        if(this.actor.statuses.has(Status.Surprised) && !isSurpriseEnding(this.actor, ending)) {
            this.useReaction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Surprised")), "base", false);
            this.useAction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Surprised")), "base", false);
            return;
        }
        if(this.actor.statuses.has(Status.Disoriented)) {
            this.useReaction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Disoriented")), "base", false);
            return;
        }
    }

    protected getDefaultRemainingMovementFromLastAction() {
        return {
            [MovementType.Walk]: 0,
            [MovementType.Swim]: 0,
            [MovementType.Fly]: 0,
            ['blink']: 0,
        }
    }

    public async applyConditionsOffTurn(statuses: Set<string>){
        for(const reactionAvailable of this.reactionsAvailable){
            if(reactionAvailable.remaining > 0){
                if(statuses.has(Status.Stunned)){
                    this.useReaction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Stunned")), reactionAvailable.name);
                }
                else if(statuses.has(Status.Surprised)){
                    this.useReaction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Surprised")), reactionAvailable.name);
                }
                else if(statuses.has(Status.Disoriented)){
                    this.useReaction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Disoriented")), reactionAvailable.name);
                }
            }
        }
    }

    /** Réduit le reste du budget selon les états actuels de l'acteur (un état vient d'arriver). */
    public async applyConditionsToMovement(){
        const flag = this.getFlag(MODULE_ID, 'remainingMovementFromLastAction');
        if(!flag) return;
        const { budget, shares } = applyConditions(flag, this.getFlag(MODULE_ID, 'movementShares'), actorMovementConditions(this.actor));
        if(foundry.utils.isEmpty(foundry.utils.diffObject(flag, budget))) return;
        await this.update(
            { flags: { [MODULE_ID]: { remainingMovementFromLastAction: budget, movementShares: shares } } } as Combatant.UpdateData,
            { turnEvents: false },
        );
    }

    /** Plus aucun état ne retire la réaction : rend celles que les états ont prises, quel qu'en soit le nom. */
    public async returnConditionReactions(){
        //TODO: Think about RAW and if this actually makes sense
        const names = ["Stunned", "Surprised", "Disoriented"].map((s) => game.i18n?.localize(`COSMERE.Status.${s}`));
        // Copie : le retrait modifie la liste, et une réserve de réactions donne une inscription de plus par état
        for(const reactionUsed of [...this.reactionsUsed]){
            if(names.includes(reactionUsed.name)) this.removeReaction(reactionUsed);
        }
    }

    /** Surprised s'est arrêté avec le tour précédent : le tour en cours, déjà calculé, n'en porte pas la pénalité. */
    public async endSurprisedPenalty(){
        // La remise à zéro du début de tour peut encore être en cours d'écriture.
        await this.actionsWritten();
        const name = game.i18n?.localize("COSMERE.Status.Surprised");
        const actions = this.actionsUsed.filter((used) => used.name == name);
        const reactions = this.reactionsUsed.filter((used) => used.name == name);
        if(!actions.length && !reactions.length) return;
        for(const used of actions) await this.removeAction(used, false);
        for(const used of reactions) await this.removeReaction(used, false);
        if(this.actor.statuses.has(Status.Disoriented)) {
            await this.useReaction(new UsedAction(1, game.i18n?.localize("COSMERE.Status.Disoriented")), "base", false);
        }
        await this.sendUpdateFromActions();
    }

    public async setMaxBaseActions(){
        this.actionsAvailableGroups[0].max = this.getMaxBaseActionsOnTurn();
        this.actionsAvailableGroups[0].recalculateRemaining();
        await this.sendUpdateFromActions();
    }

    /** Attend la fin de l'écriture des actions en cours : l'écart suivant est calculé d'après les données enregistrées. */
    public async actionsWritten(){
        await this._pendingActionsUpdate?.catch(() => undefined);
    }

    /** Réserve des actions jusqu'au début du prochain tour du combattant ; un groupe du même nom est remplacé. */
    public async addReservedActionGroup(name: string, count: number, filter: string, type: 'act' | 'rea' = 'act'){
        // Une remise à zéro en cours d'écriture : l'attendre.
        await this.actionsWritten();
        const replaced = (groups: ActionGroup[]) => [
            ...groups.filter((group) => group.name !== name),
            new ActionGroup(count, name, undefined, filter),
        ];
        if(type === 'rea') this.reactionsAvailable = replaced(this.reactionsAvailable);
        else this.actionsAvailableGroups = replaced(this.actionsAvailableGroups);
        await this.sendUpdateFromActions();
    }

    /** Retire les groupes réservés et les actions qui y ont été prises (elles ne peuvent plus être rendues). */
    public async clearReservedActionGroups(){
        const clear = (groups: ActionGroup[], used: UsedAction[]) => {
            const reserved = groups.filter((group) => group.filter !== undefined);
            if(reserved.length == 0) return undefined;
            return {
                groups: groups.filter((group) => group.filter === undefined),
                used: used.filter((action) => !reserved.some((group) => group.name == action.actionGroupUsedFromName)),
            };
        };
        const actions = clear(this.actionsAvailableGroups, this.actionsUsed);
        const reactions = clear(this.reactionsAvailable, this.reactionsUsed);
        if(!actions && !reactions) return;
        if(actions){
            this.actionsAvailableGroups = actions.groups;
            this.actionsUsed = actions.used;
        }
        if(reactions){
            this.reactionsAvailable = reactions.groups;
            this.reactionsUsed = reactions.used;
        }
        await this.sendUpdateFromActions();
    }

    /** Cette frappe serait payée par une réaction déjà prise. */
    public holdsFreeStrike(item: CosmereItem): boolean{
        return isFreeStrike(item) && this.actionsAvailableGroups.some(isPendingFreeStrike);
    }

    /** Retire la frappe réservée pas encore prise (réaction rendue, ou tour suivant) ; `name` : celle de ce nom. */
    public async dropFreeStrike(name?: string, updateNow: boolean = true){
        const kept = this.actionsAvailableGroups.filter((group) => !(isPendingFreeStrike(group) && (name === undefined || group.name === name)));
        if(kept.length == this.actionsAvailableGroups.length) return;
        this.actionsAvailableGroups = kept;
        if(updateNow) await this.sendUpdateFromActions();
    }

    public async useAction(action : UsedAction, actionGroupName? : string, updateNow: boolean = true){
        // console.log("useAction");
        let actionGroupToUse : ActionGroup | undefined;
        if(actionGroupName){
            actionGroupToUse = this.getActionGroupByName(actionGroupName);
        }
        else{
            actionGroupToUse = this.getBestGroupForAction(action);
        }

        if(!actionGroupToUse){
            return false;
        }
        actionGroupToUse.useAction(action);
        if(!this._localActionsUsed){
            this._localActionsUsed = [action];
        }
        else{
            this._localActionsUsed.push(action);
        }
        if(updateNow) await this.sendUpdateFromActions();
        return true;
    }

    public async removeAction(action: UsedAction, updateNow: boolean = true){
        let actionIndex = indexOfUsedAction(this.actionsUsed, action);
        let actionGroup = this.getActionGroupByName(action.actionGroupUsedFromName!);


        if(!actionGroup){
            return false;
        }
        actionGroup.removeAction(action);
        this._localActionsUsed?.splice(actionIndex, 1);

        if(updateNow) await this.sendUpdateFromActions();
        return true;
    }

    public async useReaction(reaction: UsedAction, reactionGroupName? : string, updateNow: boolean = true){
        let reactionGroupToUse : ActionGroup | undefined;
        if(reactionGroupName){
            reactionGroupToUse = this.getReactionGroupByName(reactionGroupName);
        }
        else{
            reactionGroupToUse = this.getBestGroupForReaction(reaction);
        }

        if(!reactionGroupToUse){
            return false;
        }
        reactionGroupToUse.useAction(reaction);
        if(!this._localReactionsUsed){
            this._localReactionsUsed = [reaction];
        }
        else{
            this._localReactionsUsed.push(reaction);
        }
        if(updateNow) await this.sendUpdateFromActions();
        return true;
    }

    public async removeReaction(reaction: UsedAction, updateNow: boolean = true){
        let reactionIndex = indexOfUsedAction(this.reactionsUsed, reaction);
        let reactionGroup = this.getReactionGroupByName(reaction.actionGroupUsedFromName!);

        if(!reactionGroup){
            return false;
        }
        reactionGroup.removeAction(reaction);
        this._localReactionsUsed?.splice(reactionIndex, 1);
        await this.dropFreeStrike(reaction.name, false);

        if(updateNow) await this.sendUpdateFromActions();
        return true;
    }

    public async useFreeAction(action: UsedAction, updateNow: boolean = true){
        if(!this._localFreeActionsUsed){
            this._localFreeActionsUsed = [action];
        }
        else{
            this._localFreeActionsUsed.push(action);
        }
        if(updateNow) await this.sendUpdateFromActions();
    }

    public async removeFreeAction(freeAction: UsedAction, updateNow: boolean = true){
        let freeActionIndex = this.freeActionsUsed.findIndex((element) => (element.cost == freeAction.cost && element.name == freeAction.name));
        this._localFreeActionsUsed?.splice(freeActionIndex, 1);
        if(updateNow) await this.sendUpdateFromActions();
    }

    public async useSpecialAction(action: UsedAction, updateNow: boolean = true){
        if(!this._localSpecialActionsUsed){
            this._localSpecialActionsUsed = [action];
        }
        else{
            this._localSpecialActionsUsed.push(action);
        }
        if(updateNow) await this.sendUpdateFromActions();
    }

    public async removeSpecialAction(specialAction: UsedAction, updateNow: boolean = true){
        let specialActionIndex = this.specialActionsUsed.findIndex((element) => (element.cost == specialAction.cost && element.name == specialAction.name));
        this._localSpecialActionsUsed?.splice(specialActionIndex, 1);
        if(updateNow) await this.sendUpdateFromActions();
    }

    public async onCombatantTurnSpeedChange(){
        //console.log(`${MODULE_ID}: Combatant ${this.combatant.id} changed turn speed`)
        this.setMaxBaseActions();
    }

    /** Coût effectif de cet objet pour ce combattant, modules compris. */
    public getItemCost(item: CosmereItem): ActionCost{
        return actionRules.costOf({ item, actor: this.actor, combatant: this, triggered: false });
    }

    public canUseItem(item: CosmereItem, cost: ActionCost = this.getItemCost(item), triggered = false): boolean{
        let groups: ActionGroup[];
        switch(cost.type){
            case ActionCostType.Action:
                groups = this.actionsAvailableGroups;
                break;
            case ActionCostType.Reaction:
                groups = this.reactionsAvailable;
                break;
            default:
                return true;
        }
        return cost.value === 0 || this.getBestGroup(groups, cost.value!, item, triggered) !== undefined;
    }
    //#endregion

    protected getMaxBaseActionsOnTurn(){
        var actionsOnTurn = 0;
        if(this.turnSpeed == TurnSpeed.Fast){
            actionsOnTurn = 2;
        }
        else{
            actionsOnTurn = 3;
        }
        return actionsOnTurn;
    }

    protected getActionGroupByName(name: string){
        for (const actionGroup of this.actionsAvailableGroups){
            if(actionGroup.name == name){
                return actionGroup;
            }
            // TODO: Error if we can't find an action group with a matching name
        }
        return this.actionsAvailableGroups[0];
    }

    protected getBestGroupForAction(action: UsedAction){
        return this.getBestGroupForUsedAction(this.actionsAvailableGroups, action);
    }

    protected getReactionGroupByName(name: string){
        for (const actionGroup of this.reactionsAvailable){
            if(actionGroup.name == name){
                return actionGroup;
            }
            // TODO: Error if we can't find an action group with a matching name
        }
        return this.reactionsAvailable[0];
    }

    protected getBestGroupForReaction(reaction: UsedAction){
        return this.getBestGroupForUsedAction(this.reactionsAvailable, reaction);
    }

    /** Action manuelle (bouton du tracker, sans objet) : le groupe cliqué, réservé ou non. */
    private getBestGroupForUsedAction(groups: ActionGroup[], action: UsedAction): ActionGroup | undefined{
        if(action.item) return this.getBestGroup(groups, action.cost, action.item, action.triggered);
        const name = action.actionGroupUsedFromName ?? "base";
        return groups.find((group) => group.name == name && group.remaining >= action.cost);
    }

    private getBestGroup(groups: ActionGroup[], cost: number, item: CosmereItem, triggered = false): ActionGroup | undefined{
        return chooseGroup(groups, cost, (filter) => actionRules.matches(filter, { item, actor: this.actor, combatant: this, triggered }));
    }
}

export namespace AdvancedCosmereCombatant {
    export type Schema = Omit<Combatant.Schema, 'initiative'>;
    export namespace Database {
        export interface Update extends Combatant.Database.Update {
            noPropagateKeys?: string[];
        }
    }
}