// Disoriented : la vision des jetons de l'acteur est réduite au rayon de ses sens (« sens obscurcis »).
//  - le MJ actif écrit la vision des jetons (documents) à l'arrivée de l'état, garde les valeurs d'origine dans un
//    drapeau du jeton et les remet au retrait ;
//  - sur le seul client d'un joueur propriétaire d'un jeton réduit, dans une scène sans vision des jetons, la vision
//    des jetons est activée en mémoire seulement (la scène n'est pas modifiée).
import { MODULE_ID } from '@module/constants';
import { getModuleSetting, SETTINGS } from '@module/settings';

export const STATUS = 'disoriented';
/** Drapeau du jeton : valeurs d'origine de sa vision tant que la réduction est posée. */
export const FLAG = 'disorientedVision';
/** Au-delà : sens non limités (Awareness 9+ ; le système donne alors `Number.MAX_SAFE_INTEGER`). */
const UNLIMITED = 1_000_000;

const applies = () => !!getModuleSetting(SETTINGS.DISORIENTED_VISION);

export interface VisionSource {
    sight?: { enabled?: boolean; range?: number | null };
    detectionModes?: { id: string; enabled?: boolean; range?: number | null }[];
}

export interface VisionOriginal {
    sightEnabled: boolean;
    sightRange: number | null;
    detectionModes: any[];
}

/** Rayon des sens à imposer à l'acteur, ou null s'il n'est pas limité (état absent, réglage coupé, sens non affectés). */
export function sensesLimit(actor: any, enabled: boolean = applies()): number | null {
    if (!enabled || !actor?.statuses?.has(STATUS)) return null;
    const senses = actor.system?.senses;
    if (senses?.obscuredAffected === false) return null;
    const range = senses?.range?.value ?? senses?.range;
    if (typeof range !== 'number' || !(range >= 0) || range >= UNLIMITED) return null;
    return range;
}

const bound = (value: number | null | undefined, limit: number) =>
    value === null || value === undefined ? limit : Math.min(value, limit);

/** Valeurs d'origine à garder, lues dans la source du jeton. */
export function snapshot(source: VisionSource): VisionOriginal {
    return {
        sightEnabled: !!source.sight?.enabled,
        sightRange: source.sight?.range ?? null,
        detectionModes: foundry.utils.deepClone(source.detectionModes ?? []),
    };
}

/**
 * Mise à jour du jeton pour un rayon donné, à partir de ses valeurs d'origine. `manageSight` : le système ne règle pas
 * lui-même `sight.range` (automatisation de vision coupée).
 */
export function limitedVision(original: VisionOriginal, limit: number, manageSight: boolean): Record<string, any> {
    const modes: any[] = original.detectionModes.map((m) => ({ ...m, range: bound(m.range, limit) }));
    // Ces deux modes sont ajoutés par Foundry à l'exécution quand ils manquent : le rayon se pose sur eux explicitement.
    if (!modes.some((m) => m.id === 'lightPerception')) modes.push({ id: 'lightPerception', enabled: true, range: limit });
    const update: Record<string, any> = { 'sight.enabled': true, detectionModes: modes };
    if (manageSight) update['sight.range'] = bound(original.sightRange, limit);
    return update;
}

/** Mise à jour qui remet les valeurs d'origine. */
export function restoredVision(original: VisionOriginal): Record<string, any> {
    return {
        'sight.enabled': original.sightEnabled,
        'sight.range': original.sightRange,
        detectionModes: original.detectionModes,
    };
}

const systemManagesSight = (actor: any) => !!actor?.getFlag?.('cosmere-rpg', 'automation.token.vision');

const flagOf = (tokenDoc: any): VisionOriginal | undefined => tokenDoc.getFlag(MODULE_ID, FLAG)?.original;

/** Écrit (ou remet) la vision d'un jeton selon le rayon voulu. Le MJ actif seulement. */
export async function syncToken(tokenDoc: any, limit: number | null): Promise<void> {
    const flagged = tokenDoc.getFlag(MODULE_ID, FLAG) as { original: VisionOriginal; limit: number } | undefined;
    if (limit === null) {
        if (!flagged) return;
        await tokenDoc.update({
            ...restoredVision(flagged.original),
            [`flags.${MODULE_ID}.-=${FLAG}`]: null,
        });
        return;
    }
    const original = flagged?.original ?? snapshot(tokenDoc._source);
    const update = limitedVision(original, limit, !systemManagesSight(tokenDoc.actor));
    if (flagged && flagged.limit === limit && sameVision(tokenDoc._source, update)) return;
    update[`flags.${MODULE_ID}.${FLAG}`] = { original, limit };
    await tokenDoc.update(update);
}

function sameVision(source: any, update: Record<string, any>): boolean {
    return (
        JSON.stringify(source.detectionModes) === JSON.stringify(update.detectionModes) &&
        (!('sight.range' in update) || source.sight?.range === update['sight.range']) &&
        source.sight?.enabled === true
    );
}

/** Les jetons de l'acteur, sur toutes les scènes. */
const tokensOf = (actor: any): any[] => {
    const found: any[] = [];
    for (const scene of (game as any).scenes) for (const t of scene.tokens) if (t.actor === actor) found.push(t);
    return found;
};

export async function syncActor(actor: any): Promise<void> {
    if (!game.user?.isActiveGM || !actor) return;
    const limit = sensesLimit(actor);
    for (const tokenDoc of tokensOf(actor)) await syncToken(tokenDoc, limit);
}

/** Tous les jetons : au prêt, au changement du réglage. */
export async function syncAll(): Promise<void> {
    if (!game.user?.isActiveGM) return;
    for (const scene of (game as any).scenes) {
        for (const tokenDoc of scene.tokens) {
            if (tokenDoc.actor) await syncToken(tokenDoc, sensesLimit(tokenDoc.actor));
        }
    }
}

function actorOfEffect(effect: any): any {
    const parent = effect?.parent;
    if (!parent) return undefined;
    return parent.documentName === 'Actor' ? parent : parent.parent?.documentName === 'Actor' ? parent.parent : undefined;
}

const touchesStatus = (effect: any) => effect?.statuses?.has?.(STATUS);

/* ---- Client du joueur : scène sans vision des jetons ---- */

let forced = false;
let sceneTokenVision: boolean | undefined;
let forcedScene: any;

/** Le jeton d'un joueur propriétaire est réduit sur la scène affichée. */
function needsForcedVision(): boolean {
    const scene = canvas?.scene as any;
    if (!scene || game.user?.isGM || !applies()) return false;
    const real = realTokenVision(scene);
    if (real) return false;
    return scene.tokens.some((t: any) => t.isOwner && t.getFlag(MODULE_ID, FLAG));
}

function realTokenVision(scene: any): boolean {
    return forced && sceneTokenVision !== undefined ? sceneTokenVision : !!scene.tokenVision;
}

/** Remplace `tokenVision` de la scène affichée, en mémoire de ce client seulement. */
function forceVision(scene: any, on: boolean) {
    if (on === forced) return;
    if (on) {
        sceneTokenVision = !!scene.tokenVision;
        Object.defineProperty(scene, 'tokenVision', {
            configurable: true,
            enumerable: true,
            get: () => true,
            // Une mise à jour de la scène écrit la vraie valeur, pas la valeur forcée.
            set: (v) => {
                sceneTokenVision = !!v;
            },
        });
    } else {
        Object.defineProperty(scene, 'tokenVision', {
            configurable: true,
            enumerable: true,
            writable: true,
            value: sceneTokenVision,
        });
        sceneTokenVision = undefined;
    }
    forced = on;
    forcedScene = on ? scene : undefined;
}

let dimming: any;

/**
 * Hors du rayon, la carte entière en grisé (comme un terrain exploré) plutôt qu'en noir : un aplat rouge sur le groupe
 * de visibilité, que le filtre de brouillard lit comme « exploré partout ».
 */
function applyDimming(on: boolean): void {
    if (dimming && !dimming.destroyed) dimming.destroy();
    dimming = undefined;
    const visibility = (canvas as any).visibility;
    if (!on || !visibility || visibility.destroyed) return;
    const { width, height } = (canvas as any).dimensions;
    const sprite = new PIXI.Sprite(PIXI.Texture.WHITE);
    sprite.tint = 0xff0000;
    sprite.width = width;
    sprite.height = height;
    sprite.name = `${MODULE_ID}.dimming`;
    visibility.addChild(sprite);
    dimming = sprite;
}

/** Met à jour la vision forcée du canevas (client du joueur). */
export function refreshForcedVision(): void {
    const scene = canvas?.scene as any;
    if (!scene || !(canvas as any).ready) return;
    const want = needsForcedVision();
    if (want === forced) return;
    forceVision(scene, want);
    applyDimming(want);
    // Les sources de vision se recalculent pour la nouvelle valeur de `tokenVision`.
    for (const token of (canvas as any).tokens.placeables) token.initializeSources();
    (canvas as any).perception.update({ refreshVision: true, refreshLighting: true, refreshOcclusion: true });
}

/** Branche les hooks (appelée au prêt). */
export function activateDisorientedVision(): void {
    const onEffect = (effect: any) => {
        if (!touchesStatus(effect)) return;
        void syncActor(actorOfEffect(effect));
    };
    Hooks.on('createActiveEffect', onEffect);
    Hooks.on('deleteActiveEffect', onEffect);
    Hooks.on('updateActiveEffect', (effect: any, change: any) => {
        if (!touchesStatus(effect) || !('disabled' in change || 'statuses' in change || 'transfer' in change)) return;
        void syncActor(actorOfEffect(effect));
    });
    // Awareness, bonus ou réglage des sens modifiés pendant l'état.
    Hooks.on('updateActor', (actor: any, change: any) => {
        if (change?.system && (change.system.attributes || change.system.senses)) void syncActor(actor);
    });
    // Jeton posé alors que l'acteur est déjà Disoriented.
    Hooks.on('createToken', (tokenDoc: any) => {
        if (game.user?.isActiveGM && tokenDoc.actor) void syncToken(tokenDoc, sensesLimit(tokenDoc.actor));
    });
    // Le réglage change : tous les jetons suivent.
    Hooks.on('closeSettingsConfig', () => void syncAll());
    Hooks.on('updateSetting', (setting: any) => {
        if (setting.key === `${MODULE_ID}.${SETTINGS.DISORIENTED_VISION}`) {
            void syncAll();
            refreshForcedVision();
        }
    });

    // Client du joueur.
    Hooks.on('canvasReady', () => {
        // Une scène quittée récupère sa propre valeur.
        if (forced && forcedScene && forcedScene !== canvas?.scene) forceVision(forcedScene, false);
        forced = false;
        sceneTokenVision = undefined;
        forcedScene = undefined;
        dimming = undefined;
        refreshForcedVision();
    });
    Hooks.on('createToken', () => refreshForcedVision());
    Hooks.on('deleteToken', () => refreshForcedVision());
    Hooks.on('updateToken', (_t: any, change: any) => {
        if (change?.flags?.[MODULE_ID]) refreshForcedVision();
    });
    Hooks.on('updateScene', (scene: any, change: any) => {
        if (scene.id !== canvas?.scene?.id || !('tokenVision' in change)) return;
        refreshForcedVision();
    });

    void syncAll();
    if (canvas?.ready) refreshForcedVision();
}
