// System Imports
import { CosmereItem } from "@system/documents";
// import { ActionGroupDataModel, ActionGroupDataSchema } from "../data/combatant/action-group";

// Module Imports

export class UsedAction{
    declare cost: number
    declare name: string
    declare actionGroupUsedFromName?: string
    /** Objet utilisé, pour les filtres des groupes réservés ; jamais enregistré. Absent : action manuelle. */
    declare item?: CosmereItem
    /** Action déclenchée par une autre, pour les filtres ; jamais enregistré. */
    declare triggered?: boolean
    /** Comprise dans l'action qui l'a déclenchée : rien n'a été payé. Enregistré, pour le tracker. */
    declare included?: boolean
    /** Prise par un état, et non par le combattant : rendue quand l'état s'en va. Enregistré. */
    declare fromState?: boolean
    constructor(cost: number, name?: string, actionGroupName?: string, item?: CosmereItem){
        this.cost = cost;
        if(item) this.item = item;
        this.actionGroupUsedFromName = actionGroupName ?? "base";
        this.name = name ?? game.i18n!.localize(`cosmere-advanced-encounters.cost_manual`);
    }

    /** `name` : l'état en cause. */
    static fromState(cost: number, name: string): UsedAction{
        const action = new UsedAction(cost, name);
        action.fromState = true;
        return action;
    }

    static DeserializeArray(inputArray: any): UsedAction[]{
        var outputArray: UsedAction[] = [];
        for(const item of inputArray){
            const action = new UsedAction(item.cost, item.name, item.actionGroupUsedFromName);
            if(item.included) action.included = true;
            if(item.fromState) action.fromState = true;
            outputArray.push(action);
        }
        return outputArray;
    }

    static SerializeArray(inputArray: UsedAction[]): Array<any>{
        var outputArray = [];
        for(const item of inputArray){
            outputArray.push(item.Serialize());
        }
        return outputArray;
    }

    private Serialize(): any{
        return {
            cost: this.cost,
            name: this.name,
            actionGroupUsedFromName: this.actionGroupUsedFromName,
            ...(this.included && { included: true }),
            ...(this.fromState && { fromState: true }),
        }
    }
}

/** Place, dans la liste, de l'action à rendre : celle prise au même groupe, sinon la première du même nom et coût. */
export function indexOfUsedAction(usedActions: UsedAction[], action: UsedAction): number{
    const same = (element: UsedAction) => (element.cost == action.cost && element.name == action.name);
    const index = usedActions.findIndex((element) => (same(element) && element.actionGroupUsedFromName == action.actionGroupUsedFromName));
    return index !== -1 ? index : usedActions.findIndex(same);
}

export class ActionGroup{
    declare max: number;
    declare remaining: number;
    declare used: number;
    declare name: string;
    /** Identifiant du filtre d'un groupe réservé (voir `../action-rules`) ; absent : groupe ordinaire. */
    declare filter?: string;
    constructor(count: number, name : string, remaining?: number, filter?: string){
        this.max = count;
        this.remaining = remaining ?? count;
        this.used = this.max - this.remaining;
        this.name = name;
        this.filter = filter;
    }

    static DeserializeArray(inputArray: any): ActionGroup[]{
        var outputArray: ActionGroup[] = [];
        for(const item of inputArray){
            outputArray.push(new ActionGroup(item.max, item.name, item.remaining, item.filter));
        }
        return outputArray;
    }

    static SerializeArray(inputArray: ActionGroup[]): Array<any>{
        var outputArray = [];
        for(const item of inputArray){
            outputArray.push(item.Serialize());
        }
        return outputArray;
    }

    private Serialize(): any{
        return {
            max: this.max,
            remaining: this.remaining,
            used: this.used,
            name: this.name,
            ...(this.filter !== undefined && { filter: this.filter }),
        }
    }

    public useAction(usedAction: UsedAction){
        let tempUsed = this.used += usedAction.cost;
        this.used = this.clamp(tempUsed);
        this.recalculateRemaining();
        usedAction.actionGroupUsedFromName = this.name;
    }

    public recalculateRemaining(){
        let tempRemaining = this.max - this.used;
        this.remaining = this.clamp(tempRemaining);
    }

    /** Trois actions au plus, ou la taille du groupe si elle est plus grande. */
    private clamp(count: number): number{
        return Math.min(Math.max(count, 0), Math.max(3, this.max));
    }

    public removeAction(usedAction: UsedAction){
        let tempUsed = this.used - usedAction.cost;
        this.used = this.clamp(tempUsed);
        this.recalculateRemaining();
        usedAction.actionGroupUsedFromName = this.name;
    }
}