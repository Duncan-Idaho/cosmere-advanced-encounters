// Faux socle des essais unitaires : la donnée que Cosmere Enhanced System 1.1.0 publie pour des états donnés. Un acteur
// d'essai est `{ uuid, name, statuses }` ; `speeds` est sa vitesse avant les états.
import { vi } from 'vitest';

const DEFINITIONS: Record<string, { changes: { actions?: any[]; speed?: any[] } }> = {
    stunned: { changes: { actions: [{ actionsLost: 2, reactionsLost: 1 }] } },
    surprised: { changes: { actions: [{ actionsLost: 1, reactionsLost: 1, fastTurn: false }] } },
    disoriented: { changes: { actions: [{ reactionsLost: 1 }] } },
    unconscious: { changes: { actions: [{ fastTurn: false, only: ['permise'] }], speed: [{ kind: 'none' }] } },
    slowed: { changes: { speed: [{ kind: 'half' }] } },
    prone: { changes: { speed: [{ kind: 'half' }] } },
    restrained: { changes: { speed: [{ kind: 'fixedOnly' }] } },
    immobilized: { changes: { speed: [{ kind: 'none' }] } },
};

const modifiers = (statuses: string[], part: 'actions' | 'speed') =>
    statuses.filter((s) => DEFINITIONS[s]?.changes[part]).map((status) => ({ source: { uuid: `effet.${status}`, label: `effet ${status}`, status }, label: status }) as any);

export function speedAnswer(statuses: string[], system: number): any {
    const kinds = statuses.flatMap((s) => DEFINITIONS[s]?.changes.speed ?? []).map(({ kind }) => kind);
    const movement = kinds.includes('none') ? 'none' : kinds.includes('fixedOnly') ? 'fixedOnly' : 'normal';
    const value = movement !== 'normal' ? 0 : kinds.includes('half') ? Math.ceil(system / 2) : system;
    return { value, system, movement, modifiers: modifiers(statuses, 'speed') };
}

export const speeds = (statuses: string[], system: Record<string, number> = { walk: 25, swim: 10, fly: 0 }): any =>
    Object.fromEntries(Object.entries(system).map(([mode, value]) => [mode, speedAnswer(statuses, value)]));

function data(actor: any): any {
    const statuses = [...actor.statuses] as string[];
    const all = statuses.flatMap((s) => DEFINITIONS[s]?.changes.actions ?? []);
    return {
        actions: {
            actionsLost: Math.max(0, ...all.map((a) => a.actionsLost ?? 0)),
            reactionsLost: Math.max(0, ...all.map((a) => a.reactionsLost ?? 0)),
            fastTurn: all.every((a) => a.fastTurn !== false),
            only: null,
            modifiers: modifiers(statuses, 'actions'),
        },
        speed: speeds(statuses, actor.speeds),
    };
}

/** L'API, posée par l'appelant sur `game.modules`. */
export const fakeCes = () => ({
    data,
    states: {
        definitions: DEFINITIONS,
        has: (actor: any, status: string) => actor.statuses.has(status),
        get: (actor: any, status: string) => ({
            instances: actor.statuses.has(status) ? [{ active: true, removable: !actor.fromItem }] : [],
        }),
    },
    usable: vi.fn((actor: any, item: any) =>
        actor.statuses.has('unconscious') && item.system.id !== 'permise'
            ? { allowed: false, by: modifiers(['unconscious'], 'actions')[0] }
            : { allowed: true, by: null },
    ),
    rules: { mode: vi.fn(() => 'auto'), run: vi.fn(async () => null) },
    turns: { on: vi.fn(), settled: vi.fn(async () => undefined) },
});

export type FakeCes = ReturnType<typeof fakeCes>;

export interface World {
    ces: FakeCes;
    settings: Record<string, unknown>;
    warnings: string[];
    combats: any[];
    modules: Record<string, any>;
    /** Ce client est le MJ actif. */
    activeGM: boolean;
    /** Un MJ est connecté. */
    gmOnline: boolean;
}

/** `game`, `ui` et `CONFIG` réduits à ce que le code lit. Les textes sont rendus « clé {données} ». */
export function stubWorld(): World {
    const ces = fakeCes();
    const world: World = {
        ces,
        settings: { conditionsApplyToActions: true, checkActionUsability: 'warn', refreshCombatantActionsWhen: 'turnStart' },
        warnings: [],
        combats: [],
        modules: { 'cosmere-enhanced-system': { active: true, api: ces } },
        activeGM: true,
        gmOnline: true,
    };
    vi.stubGlobal('game', {
        settings: { get: (_scope: string, key: string) => world.settings[key] },
        modules: { get: (id: string) => world.modules[id] },
        i18n: { localize: (key: string) => key, format: (key: string, given: object) => `${key} ${JSON.stringify(given)}` },
        users: { get activeGM() { return world.gmOnline ? {} : null; } },
        user: { id: 'moi', get isActiveGM() { return world.activeGM; } },
        get combats() {
            return Object.assign([...world.combats], { get: (id: string) => world.combats.find((c) => c.id === id) });
        },
    });
    vi.stubGlobal('ui', { notifications: { warn: (message: string) => world.warnings.push(message) } });
    vi.stubGlobal('CONFIG', { statusEffects: Object.keys(DEFINITIONS).map((id) => ({ id, name: `ÉTAT.${id}` })) });
    return world;
}
