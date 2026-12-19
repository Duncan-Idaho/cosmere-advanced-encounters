import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '@module/movement/sha256';
import {
    addToBudget,
    applyMovement,
    builtinKey,
    MovementContext,
    MovementEntries,
    MovementRegistry,
    movementFor,
    textFingerprint,
} from '@module/movement/engine';
import { BUILTIN_MOVEMENTS } from '@module/movement/builtin-list';

const SCOPE = 'cosmere-advanced-encounters';

function contexte(options: {
    id?: string;
    description?: string;
    tokenMode?: string;
    rates?: Partial<Record<string, number>>;
    flag?: Record<string, number> | undefined;
    use?: any;
} = {}) {
    let flag = options.flag;
    let shares: unknown;
    const combatant = {
        token: { movementAction: options.tokenMode ?? 'walk' },
        getFlag: vi.fn((scope: string, key: string) => {
            if (scope !== SCOPE) return undefined;
            return key === 'remainingMovementFromLastAction' ? flag : shares;
        }),
        setFlag: vi.fn(async (_scope: string, key: string, value: any) => {
            if (key === 'remainingMovementFromLastAction') flag = value;
            else shares = value;
        }),
    };
    const rates = { walk: 25, fly: 40, swim: 10, ...(options.rates ?? {}) };
    const actor = {
        system: { movement: Object.fromEntries(Object.entries(rates).map(([m, v]) => [m, { rate: { value: v } }])) },
    };
    const item = { name: 'essai', system: { id: options.id ?? 'essai', description: { value: options.description ?? '' } } };
    const ctx: MovementContext = { actor, item, combatant, options: options.use ?? {} };
    return { ctx, combatant, flag: () => flag };
}

function registre(id: string, entries: MovementEntries, builtin: Record<string, MovementEntries> = {}) {
    const r = new MovementRegistry(builtin);
    r.register(id, entries);
    return r;
}

describe('SHA-256', () => {
    it.each(['', 'abc', 'cosmere-advanced-encounters/movement:move', 'é'.repeat(100), 'x'.repeat(55), 'x'.repeat(64)])(
        'égale node:crypto pour %j',
        (texte) => {
            expect(sha256Hex(texte)).toBe(createHash('sha256').update(texte, 'utf8').digest('hex'));
        },
    );

    it("donne l'empreinte d'un identifiant connu", () => {
        expect(builtinKey('move')).toBe('a192d6c73cbae6e076a32e0bb33114a66ff8cdf346d9b36fe87316f5a5bba04c');
    });
});

describe('formes de distance', () => {
    it('feet', async () => {
        const { ctx } = contexte({ id: 'a' });
        expect(await movementFor(registre('a', { distance: { feet: 10 } }), ctx)).toEqual({ mode: 'walk', feet: 10 });
    });

    it.each([
        [1, 25],
        [0.5, 12.5],
        [0.25, 6.25],
    ] as const)('rate %s : fraction de la vitesse du mode', async (rate, attendu) => {
        const { ctx } = contexte({ id: 'a' });
        expect(await movementFor(registre('a', { distance: { rate } }), ctx)).toEqual({ mode: 'walk', feet: attendu });
    });

    it('regex : lit le groupe feet dans la description', async () => {
        const { ctx } = contexte({ id: 'a', description: '<p>Go up to <b>15</b> feet.</p>' });
        const r = registre('a', { distance: { regex: /up to (?<feet>\d+) feet/i, fallback: { feet: 5 } } });
        expect(await movementFor(r, ctx)).toEqual({ mode: 'walk', feet: 15 });
    });

    it('regex sans correspondance : fallback', async () => {
        const { ctx } = contexte({ id: 'a', description: 'nothing here' });
        const r = registre('a', { distance: { regex: /(?<feet>\d+) feet/, fallback: { rate: 1 } } });
        expect(await movementFor(r, ctx)).toEqual({ mode: 'walk', feet: 25 });
    });

    it('regex sans correspondance ni fallback : demander', async () => {
        const { ctx } = contexte({ id: 'a', description: 'nothing here' });
        const asker = vi.fn(() => 20);
        const r = registre('a', { distance: { regex: /(?<feet>\d+) feet/ } });
        expect(await movementFor(r, ctx, asker)).toEqual({ mode: 'walk', feet: 20 });
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: null, mode: 'walk' }));
    });

    it('compute : reçoit le contexte, dont la ressource dépensée', async () => {
        const { ctx } = contexte({ id: 'a', use: { consumeResponse: { amount: 3 } } });
        const compute = vi.fn((c: MovementContext) => c.options.consumeResponse.amount * 10);
        expect(await movementFor(registre('a', { distance: { compute } }), ctx)).toEqual({ mode: 'walk', feet: 30 });
        expect(compute).toHaveBeenCalledWith(ctx);
    });

    it('compute → null : demander, champ vide', async () => {
        const { ctx } = contexte({ id: 'a' });
        const asker = vi.fn(() => null);
        expect(await movementFor(registre('a', { distance: { compute: () => null } }), ctx, asker)).toBeUndefined();
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: null }));
    });

    it('ask : demande préremplie par la distance', async () => {
        const { ctx } = contexte({ id: 'a' });
        const asker = vi.fn(() => 5);
        expect(await movementFor(registre('a', { distance: { rate: 1 }, ask: true }), ctx, asker)).toEqual({ mode: 'walk', feet: 5 });
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: 25 }));
    });

    it('ask sans distance : demande à champ vide', async () => {
        const { ctx } = contexte({ id: 'a' });
        const asker = vi.fn(() => 15);
        expect(await movementFor(registre('a', { ask: true }), ctx, asker)).toEqual({ mode: 'walk', feet: 15 });
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: null }));
    });
});

describe('mode', () => {
    it('par défaut : mode du jeton', async () => {
        const { ctx } = contexte({ id: 'a', tokenMode: 'swim' });
        expect(await movementFor(registre('a', { distance: { rate: 1 } }), ctx)).toEqual({ mode: 'swim', feet: 10 });
    });

    it("celui de l'entrée l'emporte", async () => {
        const { ctx } = contexte({ id: 'a', tokenMode: 'walk' });
        expect(await movementFor(registre('a', { distance: { rate: 0.5 }, mode: 'fly' }), ctx)).toEqual({ mode: 'fly', feet: 20 });
    });
});

describe('variantes par empreinte du texte', () => {
    const texteB = '<p>Variant  B text</p>';
    const variantes = (b: string[]) => [
        { distance: { feet: 5 }, texts: ['000000000000'] },
        { distance: { feet: 40 }, texts: b },
    ];

    it('choisit la variante dont une empreinte correspond (préfixe ou entière)', async () => {
        const { ctx } = contexte({ id: 'a', description: texteB });
        const empreinte = textFingerprint('variant b text');
        expect(await movementFor(registre('a', variantes([empreinte.slice(0, 12)])), ctx)).toEqual({ mode: 'walk', feet: 40 });
        expect(await movementFor(registre('a', variantes([empreinte])), ctx)).toEqual({ mode: 'walk', feet: 40 });
    });

    it('aucune ne correspond : la première', async () => {
        const { ctx } = contexte({ id: 'a', description: 'texte traduit' });
        expect(await movementFor(registre('a', variantes(['ffffffffffff'])), ctx)).toEqual({ mode: 'walk', feet: 5 });
    });

    it("l'empreinte ne bloque pas une entrée unique", async () => {
        const { ctx } = contexte({ id: 'a', description: 'texte modifié' });
        expect(await movementFor(registre('a', [{ distance: { feet: 10 }, texts: ['ffffffffffff'] }]), ctx)).toEqual({ mode: 'walk', feet: 10 });
    });
});

describe('recherche', () => {
    it("un enregistrement de module remplace l'entrée intégrée", async () => {
        const { ctx } = contexte({ id: 'a' });
        const r = registre('a', { distance: { feet: 10 } }, { [builtinKey('a')]: { distance: { feet: 5 } } });
        expect(await movementFor(r, ctx)).toEqual({ mode: 'walk', feet: 10 });
    });

    it('liste intégrée par empreinte de l\'identifiant', async () => {
        const { ctx } = contexte({ id: 'a' });
        const r = new MovementRegistry({ [builtinKey('a')]: { distance: { feet: 5 } } });
        expect(await movementFor(r, ctx)).toEqual({ mode: 'walk', feet: 5 });
    });

    it("la liste intégrée n'est pas lue par identifiant en clair", async () => {
        const { ctx } = contexte({ id: 'a' });
        expect(await movementFor(new MovementRegistry({ a: { distance: { feet: 5 } } }), ctx)).toBeUndefined();
    });

    it('action inconnue : rien, sans demander', async () => {
        const { ctx, combatant } = contexte({ id: 'inconnue', flag: { walk: 0, swim: 0, fly: 0, blink: 0 } });
        const asker = vi.fn(() => 10);
        expect(await applyMovement(new MovementRegistry(BUILTIN_MOVEMENTS), ctx, SCOPE, asker)).toBeUndefined();
        expect(asker).not.toHaveBeenCalled();
        expect(combatant.setFlag).not.toHaveBeenCalled();
    });

    it("l'action de déplacement de base ouvre la vitesse du mode", async () => {
        const { ctx, flag } = contexte({ id: 'move', tokenMode: 'walk', flag: { walk: 0, swim: 0, fly: 0, blink: 0 } });
        await applyMovement(new MovementRegistry(BUILTIN_MOVEMENTS), ctx, SCOPE);
        expect(flag()).toEqual({ walk: 25, swim: 0, fly: 0, blink: 0 });
    });

    it('refuse un enregistrement invalide', () => {
        const r = new MovementRegistry();
        expect(() => r.register('', { distance: { feet: 5 } })).toThrow();
        expect(() => r.register('a', [])).toThrow();
        expect(() => r.register('a', {})).toThrow();
        expect(() => r.register('a', { distance: { rate: 2 } } as never)).toThrow();
        expect(() => r.register('a', { distance: { feet: 5 }, mode: 'crawl' } as never)).toThrow();
    });
});

describe('budget', () => {
    it('drapeau absent : budget neuf', async () => {
        const { ctx, flag } = contexte({ id: 'a', flag: undefined });
        await applyMovement(registre('a', { distance: { feet: 10 } }), ctx, SCOPE);
        expect(flag()).toEqual({ walk: 10, swim: 0, fly: 0, blink: 0 });
    });

    it("ajoute au mode sans modifier l'objet du drapeau en place", async () => {
        const initial = { walk: 5, swim: 0, fly: 0, blink: 0 };
        const { ctx, flag } = contexte({ id: 'a', flag: initial });
        await applyMovement(registre('a', { distance: { feet: 10 } }), ctx, SCOPE);
        expect(initial).toEqual({ walk: 5, swim: 0, fly: 0, blink: 0 });
        expect(flag()).toEqual({ walk: 15, swim: 0, fly: 0, blink: 0 });
        expect(flag()).not.toBe(initial);
    });

    it('addToBudget copie', () => {
        const initial = { walk: 1, swim: 2, fly: 3, blink: 4 };
        expect(addToBudget(initial, 'fly', 10)).toEqual({ walk: 1, swim: 2, fly: 13, blink: 4 });
        expect(initial.fly).toBe(3);
    });
});
