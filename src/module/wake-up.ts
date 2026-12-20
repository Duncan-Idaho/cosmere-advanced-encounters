// Reprendre conscience : à la fin du tour d'un personnage joueur Unconscious, un message avec un bouton (au joueur et
// au MJ). Le bouton retire Unconscious (pas Prone) et met la santé à 1 si elle est à 0.
// Cosmere Advanced Cards propose déjà « retirer Unconscious » quand la santé repasse au-dessus de 0 : avec lui, ce
// message ne vient que si la santé est à 0 ; sans lui, il vient toujours.
import { MODULE_ID } from '@module/constants';
import { getModuleSetting, SETTINGS } from '@module/settings';

const STATUS = 'unconscious';
const CARDS_MODULE = 'cosmere-advanced-cards';
const BUTTON = 'cae-wake-up';

const applies = () => !!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS);
const health = (actor: any): number => actor.system?.resources?.hea?.value ?? 0;
const cardsActive = () => !!(game as any).modules?.get(CARDS_MODULE)?.active;

/** Ce personnage peut-il reprendre conscience ? Un PNJ ne le fait qu'en retrouvant de la santé. */
export function canWakeUp(actor: any): boolean {
    return !!actor && actor.type === 'character' && !!actor.statuses?.has(STATUS);
}

/** Le message doit-il être proposé à la fin de ce tour ? */
export function offersWakeUp(actor: any): boolean {
    if (!applies() || !canWakeUp(actor)) return false;
    return health(actor) <= 0 || !cardsActive();
}

/** Les utilisateurs qui voient le message : le MJ et les propriétaires du personnage. */
function recipients(actor: any): string[] {
    const OWNER = foundry.CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER;
    return [...(game as any).users]
        .filter((user: any) => user.isGM || actor.testUserPermission(user, OWNER))
        .map((user: any) => user.id as string);
}

/** Fin du tour du combattant (le MJ actif seulement) : propose de reprendre conscience. */
export async function offerWakeUp(combatant: any): Promise<void> {
    const actor = combatant?.actor;
    if (!offersWakeUp(actor)) return;
    const g = game as any;
    const name = foundry.utils.escapeHTML(combatant.name ?? actor.name);
    const content =
        `<p>${g.i18n.format(`${MODULE_ID}.wake_up.message`, { actor: name })}</p>` +
        `<button type="button" class="${BUTTON}" data-actor-uuid="${actor.uuid}">` +
        `<i class="fa-solid fa-bed"></i> ${g.i18n.localize(`${MODULE_ID}.wake_up.button`)}</button>`;
    await (ChatMessage as any).create({
        content,
        speaker: (ChatMessage as any).getSpeaker({ actor, token: combatant.token }),
        whisper: recipients(actor),
        flags: { [MODULE_ID]: { wakeUp: actor.uuid } },
    });
}

let pending = new Set<string>();

/** Le bouton : retire Unconscious puis, si la santé est à 0, la met à 1 (dans cet ordre : la carte de Cosmere Advanced Cards ne se déclenche pas). */
export async function wakeUp(actor: any): Promise<boolean> {
    const g = game as any;
    if (!actor?.isOwner) return false;
    if (!canWakeUp(actor) || pending.has(actor.uuid)) return false;
    pending.add(actor.uuid);
    try {
        await actor.toggleStatusEffect(STATUS, { active: false });
        if (actor.statuses.has(STATUS)) {
            // Unconscious porté par un effet à plusieurs états ou par un objet : le système ne le retire pas ainsi.
            ui.notifications?.warn(g.i18n.format(`${MODULE_ID}.warning.cannotWakeUp`, { actor: actor.name }));
            return false;
        }
        if (health(actor) <= 0) await actor.update({ 'system.resources.hea.value': 1 });
        return true;
    } finally {
        pending.delete(actor.uuid);
    }
}

/** Branche le bouton d'un message rendu. */
export function bindWakeUpButton(message: any, html: HTMLElement): void {
    const uuid = message.getFlag?.(MODULE_ID, 'wakeUp');
    if (!uuid) return;
    const button = html.querySelector<HTMLButtonElement>(`button.${BUTTON}`);
    if (!button) return;
    const actor = fromUuidSync(uuid) as any;
    const usable = () => !!actor && actor.isOwner && canWakeUp(actor);
    button.disabled = !usable();
    button.addEventListener('click', (event) => {
        event.preventDefault();
        event.stopPropagation();
        button.disabled = true;
        void wakeUp(actor).then((done) => {
            if (!done) button.disabled = !usable();
        });
    });
}

/** Pour les essais : remet à zéro les clics en cours. */
export function resetWakeUp(): void {
    pending = new Set();
}
