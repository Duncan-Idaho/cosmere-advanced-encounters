// L'API des états telle qu'un autre module la reçoit : relever un combattant, lire sa vitesse.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { MODULE_ID } from '@module/constants';
import { exposeStatesApi, type StatesApi } from '@module/states-api';

// Énumérations constantes du système, effacées à la compilation du module : absentes sous Vitest.
vi.mock('@src/declarations/cosmere-rpg/types/cosmere', () => ({ MovementType: { Walk: 'walk', Swim: 'swim', Fly: 'fly' } }));

let settings: Record<string, unknown>;
let warnings: string[];
let api: StatesApi;

beforeEach(() => {
    settings = { conditionsApplyToActions: true };
    warnings = [];
    const module: any = { api: { existante: true } };
    const g = globalThis as any;
    g.game = {
        modules: { get: (id: string) => (id === MODULE_ID ? module : undefined) },
        settings: { get: (_scope: string, key: string) => settings[key] },
        i18n: { format: (key: string) => key, localize: (key: string) => key },
    };
    g.ui = { notifications: { warn: (message: string) => warnings.push(message) } };
    exposeStatesApi();
    expect(module.api.existante).toBe(true);
    api = module.api;
});

/** Combattant dont chaque écriture prend du temps ; `writes` note celles qui sont finies. */
function combattant(statuses: string[], { isOwner = true, started = true, stuck = false } = {}) {
    const flags: Record<string, any> = {};
    const writes: string[] = [];
    const later = () => new Promise((resolve) => setTimeout(resolve, 1));
    const actor = {
        uuid: 'Actor.essai',
        name: 'Essai',
        statuses: new Set(statuses),
        system: { movement: { walk: { rate: { value: 25 } }, fly: { rate: { value: 0 } } } },
        toggleStatusEffect: async (id: string) => {
            await later();
            if (!stuck) actor.statuses.delete(id);
            writes.push('état');
        },
    };
    return {
        actor,
        isOwner,
        parent: { started },
        flags,
        writes,
        getFlag: (_scope: string, key: string) => flags[key],
        update: async (change: any) => {
            await later();
            Object.assign(flags, change.flags[MODULE_ID]);
            writes.push('vitesse');
        },
        useFreeAction: vi.fn(async () => {
            await later();
            writes.push('action');
        }),
    } as any;
}

describe('se relever', () => {
    it('relève, et ne rend la main qu’une fois tout écrit', async () => {
        const c = combattant(['prone']);
        expect(api.canStandUp(c)).toBe(true);
        expect(await api.standUp(c)).toBe(true);
        expect(c.writes).toEqual(['état', 'vitesse', 'action']);
        expect(api.canStandUp(c)).toBe(false);
        expect(api.getSpeed(c, 'walk')).toBe(20);
    });

    it.each([
        ['sans Prone', combattant([])],
        ['sans droit', combattant(['prone'], { isOwner: false })],
        ['combat non commencé', combattant(['prone'], { started: false })],
        ['Restrained', combattant(['prone', 'restrained'])],
    ])('%s : refusé, rien d’écrit', async (_nom, c) => {
        expect(api.canStandUp(c)).toBe(false);
        expect(await api.standUp(c)).toBe(false);
        expect(c.writes).toEqual([]);
        expect(warnings).toEqual([]);
    });

    it('combattant hors d’un combat, réglage désactivé : refusé', () => {
        expect(api.canStandUp({ ...combattant(['prone']), parent: null })).toBe(false);
        settings.conditionsApplyToActions = false;
        expect(api.canStandUp(combattant(['prone']))).toBe(false);
    });

    it('deux appels à la fois : un seul relève', async () => {
        const c = combattant(['prone']);
        expect(await Promise.all([api.standUp(c), api.standUp(c)])).toEqual([true, false]);
        expect(c.useFreeAction).toHaveBeenCalledTimes(1);
    });

    it('Prone que le système ne retire pas : averti, `false`, ni action ni réduction', async () => {
        const c = combattant(['prone'], { stuck: true });
        expect(await api.standUp(c)).toBe(false);
        expect(warnings).toHaveLength(1);
        expect(c.writes).toEqual(['état']);
    });
});

describe('getSpeed', () => {
    it.each([
        [[], 0, 25],
        [['slowed', 'prone'], 0, 13],
        [['slowed'], 5, 10],
        [['restrained'], 0, 0],
        [['unconscious'], 0, 0],
    ])('%j, %i pieds retirés → %i', (statuses, penalty, expected) => {
        const c = combattant(statuses as string[]);
        c.flags.standUpSpeedPenalty = penalty;
        expect(api.getSpeed(c, 'walk')).toBe(expected);
    });

    it('vitesse nulle : 0 ; mode sans vitesse : null', () => {
        const c = combattant([]);
        expect(api.getSpeed(c, 'fly')).toBe(0);
        expect(api.getSpeed(c, 'blink')).toBeNull();
        expect(api.getSpeed({ ...c, actor: null }, 'walk')).toBeNull();
    });

    it('réglage désactivé : la vitesse de la fiche', () => {
        settings.conditionsApplyToActions = false;
        const c = combattant(['slowed']);
        c.flags.standUpSpeedPenalty = 5;
        expect(api.getSpeed(c, 'walk')).toBe(25);
    });
});
