// Surprised : retiré d'office à la fin du tour s'il était déjà là à son début ; avertissement au tour rapide.
import { MODULE_ID } from '@module/constants';
import { getModuleSetting, SETTINGS } from '@module/settings';

const STATUS = 'surprised';
/** Drapeau du combattant : les effets Surprised présents au début de son tour en cours. */
export const SURPRISED_AT_TURN_START = 'surprisedAtTurnStart';
/** Option de suppression d'un effet : la réaction qu'il a prise n'est pas rendue. */
export const KEEP_REACTION = 'caeKeepReaction';

let queue: Promise<unknown> = Promise.resolve();

/** Un changement de tour à la fois, dans l'ordre : le tour fini est réglé avant que le suivant commence. */
export function inTurnOrder<T>(task: () => Promise<T>): Promise<T> {
    const result = queue.then(task);
    queue = result.catch(() => undefined);
    return result;
}

const applies = () => !!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS);

function record(combatant: any, effectIds: string[]) {
    return combatant.update(
        { flags: { [MODULE_ID]: { [SURPRISED_AT_TURN_START]: effectIds } } },
        { turnEvents: false },
    );
}

export const isActiveEffect = (effect: any): boolean => effect.active ?? !effect.disabled;

/** Les effets du personnage, ceux de ses objets transférés compris. */
export const applicableEffects = (actor: any): any[] =>
    actor.allApplicableEffects ? [...actor.allApplicableEffects()] : [...actor.effects.values()];

/** Les effets Surprised posés directement sur le personnage : les seuls notés et retirés d'office. */
const directSurprisedEffects = (actor: any): any[] =>
    [...actor.effects.filter((e: any) => isActiveEffect(e) && e.statuses.has(STATUS))];

/** Les effets que la fin des tours autres que celui en cours va retirer. */
export function endingSurprisedEffects(combat: any, currentId: string | null): Set<string> {
    const ids = new Set<string>();
    if (!applies()) return ids;
    for (const combatant of combat.combatants) {
        if (combatant.id === currentId) continue;
        for (const id of combatant.getFlag(MODULE_ID, SURPRISED_AT_TURN_START) ?? []) ids.add(id);
    }
    return ids;
}

/** Vrai si l'acteur n'est plus Surprised une fois ces effets retirés (boss : même acteur au tour suivant). */
export function isSurpriseEnding(actor: any, ending: Set<string>): boolean {
    if (!ending.size) return false;
    const direct = new Set(directSurprisedEffects(actor));
    const surprised = applicableEffects(actor).filter((e) => isActiveEffect(e) && e.statuses.has(STATUS));
    return surprised.length > 0 && surprised.every((e) => direct.has(e) && ending.has(e.id));
}

/**
 * Note les effets présents quand le tour du combattant commence. Ils sont lus tout de suite ; seule l'écriture
 * attend son tour.
 */
export async function startSurprisedTurn(combatant: any, ending: Set<string> = new Set()): Promise<void> {
    if (!applies() || !combatant.actor) return;
    const ids = directSurprisedEffects(combatant.actor)
        .map((e) => e.id as string)
        .filter((id) => !ending.has(id));
    if (ids.length) await inTurnOrder(() => record(combatant, ids));
}

/** Finit les tours autres que celui en cours : retire les effets notés à leur début. */
export async function endSurprisedTurns(combat: any, currentId: string | null): Promise<void> {
    for (const combatant of combat.combatants) {
        if (combatant.id === currentId) continue;
        const ids: string[] | undefined = combatant.getFlag(MODULE_ID, SURPRISED_AT_TURN_START);
        if (!ids?.length) continue;
        await record(combatant, []);
        const actor = combatant.actor;
        // Un effet retiré puis redonné pendant le tour a un autre identifiant : il reste.
        const present = ids.filter((id) => actor?.effects.get(id));
        if (!applies() || !present.length) continue;
        await actor.deleteEmbeddedDocuments('ActiveEffect', present, { [KEEP_REACTION]: true });
        await announceRemoval(combatant);
    }
}

async function announceRemoval(combatant: any) {
    const g = game as any;
    const content = g.i18n.format(`${MODULE_ID}.surprised.removed`, {
        actor: foundry.utils.escapeHTML(combatant.name ?? combatant.actor.name),
    });
    const whisper = combatant.hidden ? [...g.users].filter((u: any) => u.isGM).map((u: any) => u.id) : undefined;
    await (ChatMessage as any).create({
        content,
        speaker: (ChatMessage as any).getSpeaker({ actor: combatant.actor, token: combatant.token }),
        ...(whisper ? { whisper } : {}),
    });
}

/** Le tour rapide d'un boss est imposé : pas d'avertissement. */
export function warnFastTurnWhileSurprised(combatant: any): void {
    if (!applies() || combatant.isBoss || !combatant.actor?.statuses.has(STATUS)) return;
    ui.notifications?.warn(
        (game as any).i18n.format(`${MODULE_ID}.warning.surprisedFastTurn`, { actor: combatant.actor.name }),
    );
}
