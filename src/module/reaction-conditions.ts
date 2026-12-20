// Les états qui prennent la réaction : même effet, posés sur le personnage ou rangés dans un de ses objets.
import { getModuleSetting, RefreshCombatantActionsWhenOptions, SETTINGS } from '@module/settings';
import { applicableEffects, isActiveEffect, KEEP_REACTION } from '@module/surprised';

const BLOCKING = ['stunned', 'surprised', 'disoriented'];
/** Après la fin d'un tour, un Surprised qui s'arrête est pris pour un arrêt de fin de tour (autre module). */
export const TURN_END_WINDOW = 3000;

const turnEnds = new WeakMap<object, number>();

/** Le tour d'un combattant de cet acteur vient de finir. */
export function noteTurnEnd(actor: object): void {
    turnEnds.set(actor, Date.now());
}

const applies = () => !!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS);
const blocks = (effect: any) => BLOCKING.some((status) => effect.statuses.has(status));

/** L'acteur que l'effet modifie ; aucun pour un effet d'objet non transféré. */
export const affectedActor = (effect: any): any =>
    effect.target?.documentName === 'Actor' ? effect.target : null;

const combatantsOf = (actor: any): any[] =>
    [...((game as any).combats ?? [])].flatMap((combat: any) => [...combat.combatants]).filter((c: any) => c.actor === actor);

function arrive(actor: any, effects: any[]): void {
    if (!actor || !effects.length || !applies()) return;
    const statuses = new Set<string>(effects.flatMap((effect) => [...effect.statuses]));
    for (const combatant of combatantsOf(actor)) void combatant.applyConditionsOffTurn(statuses);
}

function leave(actor: any, effects: any[], options: object): void {
    if (!actor || !effects.length || !applies()) return;
    // Retrait de fin de tour : la réaction ne revient qu'au tour suivant
    if ((options as Record<string, unknown>)?.[KEEP_REACTION]) return;
    const gone = new Set(effects);
    const remaining = applicableEffects(actor).filter((e) => !gone.has(e) && isActiveEffect(e) && blocks(e));
    const surpriseEnds =
        effects.some((e) => e.statuses.has('surprised')) && !remaining.some((e) => e.statuses.has('surprised'));
    if (surpriseEnds && Date.now() - (turnEnds.get(actor) ?? -Infinity) <= TURN_END_WINDOW) {
        endedWithTurn(actor);
        return;
    }
    if (remaining.length) return;
    for (const combatant of combatantsOf(actor)) void combatant.returnConditionReactions();
}

/** Boss : son tour suivant a pu être calculé avant que l'état ne s'arrête ; il n'est pas pénalisé une seconde fois. */
function endedWithTurn(actor: any): void {
    if (getModuleSetting(SETTINGS.REFRESH_COMBATANT_ACTIONS_WHEN) !== RefreshCombatantActionsWhenOptions.turnStart) return;
    for (const combat of (game as any).combats ?? []) {
        if (combat.combatant?.actor === actor) void combat.combatant.endSurprisedPenalty();
    }
}

/** Un effet créé. */
export function effectArrived(effect: any): void {
    if (isActiveEffect(effect) && blocks(effect)) arrive(affectedActor(effect), [effect]);
}

/** Un effet supprimé. */
export function effectLeft(effect: any, options: object): void {
    if (isActiveEffect(effect) && blocks(effect)) leave(affectedActor(effect), [effect], options);
}

/** Un effet modifié : seules l'activation et la désactivation comptent. */
export function effectToggled(effect: any, change: object, options: object): void {
    if (!('disabled' in change) || !blocks(effect)) return;
    if (effect.disabled) leave(affectedActor(effect), [effect], options);
    else effectArrived(effect);
}

/** Les effets qu'un objet du personnage lui applique. Sa création et sa suppression ne créent pas d'effet. */
const itemEffects = (item: any): any[] =>
    item.parent?.documentName === 'Actor'
        ? [...item.effects].filter((e: any) => isActiveEffect(e) && blocks(e) && affectedActor(e) === item.parent)
        : [];

export function itemArrived(item: any): void {
    arrive(item.parent, itemEffects(item));
}

export function itemLeft(item: any, options: object): void {
    leave(item.parent, itemEffects(item), options);
}
