// Réglages de monde de la sélection du jeton depuis le tracker.
import { MODULE_ID } from '@module/constants';
import type { Audience } from './rules';

export const TRACKER_SETTINGS = {
    CLICK_SELECT: 'trackerClickSelect',
    CLICK_PAN: 'trackerClickPan',
    DOUBLE_CLICK_NO_SELECT: 'trackerDoubleClickNoSelect',
    TURN_START_SELECT: 'turnStartSelect',
    TURN_START_PAN: 'turnStartPan',
} as const;

type Key = (typeof TRACKER_SETTINGS)[keyof typeof TRACKER_SETTINGS];

export function getTrackerSetting<T extends Audience | boolean>(key: Key): T {
    return (game.settings as any).get(MODULE_ID, key) as T;
}

export function registerTrackerSelectionSettings() {
    // Des clés de traduction : Foundry les traduit à l'affichage (les langues ne sont pas chargées à `init`).
    const audiences = {
        off: `${MODULE_ID}.settings.audience.off`,
        gm: `${MODULE_ID}.settings.audience.gm`,
        all: `${MODULE_ID}.settings.audience.all`,
    };
    const register = (key: Key, data: { type: typeof String | typeof Boolean; default: Audience | boolean }) => {
        (game.settings as any).register(MODULE_ID, key, {
            name: `${MODULE_ID}.settings.${key}.name`,
            hint: `${MODULE_ID}.settings.${key}.hint`,
            scope: 'world',
            config: true,
            ...(data.type === String ? { choices: audiences } : {}),
            ...data,
        });
    };

    register(TRACKER_SETTINGS.CLICK_SELECT, { type: String, default: 'gm' });
    register(TRACKER_SETTINGS.CLICK_PAN, { type: Boolean, default: true });
    register(TRACKER_SETTINGS.DOUBLE_CLICK_NO_SELECT, { type: Boolean, default: true });
    register(TRACKER_SETTINGS.TURN_START_SELECT, { type: String, default: 'gm' });
    register(TRACKER_SETTINGS.TURN_START_PAN, { type: Boolean, default: false });
}
