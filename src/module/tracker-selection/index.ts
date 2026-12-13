// Sélection du jeton depuis le tracker : au clic sur une ligne et au début du tour. Tout est local à chaque
// poste. Le cœur sélectionne au clic (`activateCombatant`), mais le système reprend ce nom pour « Activate Turn ».
import { rowClickActions, turnStartActions, type Actions, type Audience } from './rules';
import { getTrackerSetting, TRACKER_SETTINGS } from './settings';

export { registerTrackerSelectionSettings } from './settings';

/** Attente du second clic d'un double-clic. */
const DOUBLE_CLICK_DELAY = 250;

/** Les éléments de la ligne qui ont leur propre geste. */
const CONTROLS = 'button, a, input, select, [data-action], img.token-effect';

/** Le jeton du combattant, s'il est sur la scène affichée. */
function shownToken(combatant: any): any {
    const canvas = (globalThis as any).canvas;
    if (!canvas?.ready || combatant.sceneId !== canvas.scene?.id) return null;
    return combatant.token?.object ?? null;
}

function apply(token: any, { select, pan }: Actions) {
    // Comme le cœur : sans effet si le calque des jetons n'est pas actif.
    if (select) token.control({ releaseOthers: true });
    if (pan) void (globalThis as any).canvas.animatePan(token.center);
}

const owns = (combatant: any): boolean => combatant.actor?.testUserPermission(game.user, 'OWNER') ?? !!game.user?.isGM;

function clickRow(combatant: any) {
    const token = shownToken(combatant);
    if (!token) return;
    apply(
        token,
        rowClickActions({
            audience: getTrackerSetting<Audience>(TRACKER_SETTINGS.CLICK_SELECT),
            isGM: !!game.user?.isGM,
            owned: owns(combatant),
            visible: token.visible,
            pan: getTrackerSetting<boolean>(TRACKER_SETTINGS.CLICK_PAN),
        }),
    );
}

/** Écoute les clics sur les lignes d'un tracker (celui de la barre latérale comme une fenêtre détachée). */
export function listenToRowClicks(tracker: { element: HTMLElement; viewed: any }) {
    let pending: ReturnType<typeof setTimeout> | undefined;
    const cancel = () => clearTimeout(pending);

    tracker.element.addEventListener('click', (event) => {
        const target = event.target as HTMLElement;
        const row = target.closest<HTMLElement>('li.combatant[data-combatant-id]');
        if (!row || target.closest(CONTROLS)) return;
        const combatant = tracker.viewed?.combatants.get(row.dataset.combatantId);
        if (!combatant) return;

        cancel();
        if (!getTrackerSetting<boolean>(TRACKER_SETTINGS.DOUBLE_CLICK_NO_SELECT)) clickRow(combatant);
        // `detail` compte les clics rapprochés : le second ne sélectionne pas, il ouvre la fiche (cœur).
        else if (event.detail < 2) pending = setTimeout(() => clickRow(combatant), DOUBLE_CLICK_DELAY);
    });
    tracker.element.addEventListener('dblclick', cancel);
}

/** Le tour d'un combattant commence, quelle qu'en soit la cause : chaque poste regarde s'il le sélectionne. */
export function activateTurnSelection() {
    Hooks.on('combatTurnChange', (combat: any, prior: any, current: any) => {
        if (!current.combatantId) return;
        // Le même combattant qui change de place dans l'ordre ne commence pas un tour.
        if (prior?.combatantId === current.combatantId && prior?.round === current.round) return;
        const combatant = combat.combatants.get(current.combatantId);
        if (!combatant?.actor) return;
        const token = shownToken(combatant);
        if (!token) return;
        apply(
            token,
            turnStartActions({
                audience: getTrackerSetting<Audience>(TRACKER_SETTINGS.TURN_START_SELECT),
                isGM: !!game.user?.isGM,
                owned: owns(combatant),
                hasPlayerOwner: combatant.actor.hasPlayerOwner,
                pan: getTrackerSetting<boolean>(TRACKER_SETTINGS.TURN_START_PAN),
            }),
        );
    });
}
