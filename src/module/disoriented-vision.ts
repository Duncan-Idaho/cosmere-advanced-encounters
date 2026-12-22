// Disoriented : la vision des jetons de l'acteur est réduite au rayon de ses sens (« sens obscurcis »).
//  - le MJ actif écrit la vision des jetons (documents) à l'arrivée de l'état, garde les valeurs d'origine dans un
//    drapeau du jeton et les remet au retrait ;
//  - sur le seul client d'un joueur propriétaire d'un jeton réduit, seuls ses jetons réduits donnent la vue (pas ceux
//    des alliés qu'il observe), sauf quand il en sélectionne un autre à lui ; dans une scène sans vision des jetons,
//    celle-ci est activée en mémoire seulement (la scène n'est pas modifiée).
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
    /** La portée de vue suivait le rayon des sens (automatisation du système) : elle le suit encore au retour. */
    followsSenses?: boolean;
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

/**
 * Valeurs d'origine à garder, lues dans la source du jeton. `systemRange` : portée que le système donne au jeton quand
 * il la règle lui-même ; une autre portée a été choisie à la main et se garde telle quelle.
 */
export function snapshot(source: VisionSource, systemRange?: number | null): VisionOriginal {
    return {
        ...(systemRange !== undefined && (source.sight?.range ?? null) === systemRange ? { followsSenses: true } : {}),
        sightEnabled: !!source.sight?.enabled,
        sightRange: source.sight?.range ?? null,
        detectionModes: foundry.utils.deepClone(source.detectionModes ?? []),
    };
}

/** Mise à jour du jeton pour un rayon donné, à partir de ses valeurs d'origine. */
export function limitedVision(original: VisionOriginal, limit: number): Record<string, any> {
    const modes: any[] = original.detectionModes.map((m) => ({ ...m, range: bound(m.range, limit) }));
    // Ce mode est ajouté par Foundry à l'exécution quand il manque : le rayon se pose sur lui explicitement.
    if (!modes.some((m) => m.id === 'lightPerception')) modes.push({ id: 'lightPerception', enabled: true, range: limit });
    return {
        'sight.enabled': true,
        'sight.range': original.followsSenses ? limit : bound(original.sightRange, limit),
        detectionModes: modes,
    };
}

/** Mise à jour qui remet les valeurs d'origine. */
export function restoredVision(original: VisionOriginal, systemRange?: number | null): Record<string, any> {
    return {
        'sight.enabled': original.sightEnabled,
        'sight.range': original.followsSenses && systemRange !== undefined ? systemRange : original.sightRange,
        detectionModes: original.detectionModes,
    };
}

/** Portée de vue que le système donne aux jetons de l'acteur ; undefined s'il ne la règle pas. */
function systemSightRange(actor: any): number | null | undefined {
    if (!actor?.getFlag?.('cosmere-rpg', 'automation.token.vision')) return undefined;
    const senses = actor.system?.senses;
    return senses?.obscuredAffected === false ? null : senses?.range?.value;
}

/** Écrit (ou remet) la vision d'un jeton selon le rayon voulu. Le MJ actif seulement. */
export async function syncToken(tokenDoc: any, limit: number | null): Promise<void> {
    const flagged = tokenDoc.getFlag(MODULE_ID, FLAG) as { original: VisionOriginal; limit: number } | undefined;
    if (limit === null) {
        if (!flagged) return;
        await tokenDoc.update({
            ...restoredVision(flagged.original, systemSightRange(tokenDoc.actor)),
            [`flags.${MODULE_ID}.-=${FLAG}`]: null,
        });
        return;
    }
    const original = flagged?.original ?? snapshot(tokenDoc._source, systemSightRange(tokenDoc.actor));
    const update = limitedVision(original, limit);
    if (flagged && flagged.limit === limit && sameVision(tokenDoc._source, update)) return;
    update[`flags.${MODULE_ID}.${FLAG}`] = { original, limit };
    await tokenDoc.update(update);
}

function sameVision(source: any, update: Record<string, any>): boolean {
    return (
        JSON.stringify(source.detectionModes) === JSON.stringify(update.detectionModes) &&
        source.sight?.range === update['sight.range'] &&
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

/* ---- Client du joueur ---- */

/** Seuls les jetons réduits du joueur donnent la vue. */
let restricted = false;
/** `tokenVision` de la scène affichée est remplacée en mémoire. */
let forced = false;
let sceneTokenVision: boolean | undefined;
let forcedScene: any;

/** Jeton réduit d'un acteur que ce joueur possède. */
const isReduced = (tokenDoc: any): boolean => !!tokenDoc?.isOwner && !!tokenDoc.getFlag(MODULE_ID, FLAG);

/** Le joueur possède un jeton réduit sur la scène affichée, et n'a pas sélectionné un autre de ses jetons. */
function needsRestriction(): boolean {
    const scene = canvas?.scene as any;
    if (!scene || game.user?.isGM || !applies()) return false;
    if (!scene.tokens.some(isReduced)) return false;
    return !(canvas as any).tokens.controlled.some((t: any) => t.document.isOwner && !isReduced(t.document));
}

/** Tant que la vue est réduite, un jeton allié observé ou non réduit n'est pas une source de vision. */
function wrapVisionSource(): void {
    const prototype = (CONFIG as any).Token.objectClass.prototype;
    const original = prototype._isVisionSource;
    prototype._isVisionSource = function (this: any): boolean {
        const result = original.call(this);
        if (!restricted) return result;
        if (!isReduced(this.document)) return false;
        if (result) return true;
        // Foundry l'écarte quand un allié observé est sélectionné : le jeton réduit garde alors la vue.
        if (!this.hasSight || this.document.hidden) return false;
        return !this.layer.controlled.some((t: any) => isReduced(t.document));
    };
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

/** Met à jour la vue réduite du canevas (client du joueur). */
export function refreshPlayerVision(): void {
    const scene = canvas?.scene as any;
    if (!scene || !(canvas as any).ready) return;
    const restrict = needsRestriction();
    const force = restrict && !realTokenVision(scene);
    if (restrict === restricted && force === forced) return;
    restricted = restrict;
    if (force !== forced) {
        forceVision(scene, force);
        applyDimming(force);
    }
    // Les sources de vision se recalculent pour les nouvelles valeurs.
    for (const token of (canvas as any).tokens.placeables) token.initializeSources();
    (canvas as any).perception.update({ refreshVision: true, refreshLighting: true, refreshOcclusion: true });
}

/** Le canevas se vide (autre scène, ou la même redessinée) : la scène reprend sa propre valeur. */
function releasePlayerVision(): void {
    if (forced) forceVision(forcedScene, false);
    applyDimming(false);
    restricted = false;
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
    // Le réglage change : tous les jetons suivent. La première fois, Foundry crée le réglage au lieu de le modifier.
    const onSetting = (setting: any) => {
        if (setting.key !== `${MODULE_ID}.${SETTINGS.DISORIENTED_VISION}`) return;
        void syncAll();
        refreshPlayerVision();
    };
    Hooks.on('createSetting', onSetting);
    Hooks.on('updateSetting', onSetting);

    // Client du joueur.
    wrapVisionSource();
    Hooks.on('canvasTearDown', () => releasePlayerVision());
    Hooks.on('canvasReady', () => refreshPlayerVision());
    Hooks.on('controlToken', () => refreshPlayerVision());
    Hooks.on('createToken', () => refreshPlayerVision());
    Hooks.on('deleteToken', () => refreshPlayerVision());
    Hooks.on('updateToken', (_t: any, change: any) => {
        if (change?.flags?.[MODULE_ID]) refreshPlayerVision();
    });
    Hooks.on('updateScene', (scene: any, change: any) => {
        if (scene.id !== canvas?.scene?.id || !('tokenVision' in change)) return;
        refreshPlayerVision();
    });

    void syncAll();
    if (canvas?.ready) refreshPlayerVision();
}
