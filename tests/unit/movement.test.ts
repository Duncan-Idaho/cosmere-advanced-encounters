import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { sha256Hex } from '@module/movement/sha256';
import { NO_CONDITIONS } from '@module/movement/conditions';
import { MovementContext, startMovement } from '@module/movement/engine';

const SCOPE = 'cosmere-advanced-encounters';
const RATES: Record<string, number | null> = { walk: 25, fly: 40, swim: 10, blink: null };

function contexte({ tokenMode = 'walk', flag }: { tokenMode?: string; flag?: Record<string, number> } = {}) {
    const flags: Record<string, any> = { remainingMovementFromLastAction: flag };
    const combatant = {
        token: { movementAction: tokenMode },
        getFlag: vi.fn((scope: string, key: string) => (scope === SCOPE ? flags[key] : undefined)),
        setFlag: vi.fn(async (_scope: string, key: string, value: any) => {
            flags[key] = value;
        }),
    };
    const ctx: MovementContext = { item: { name: 'essai' }, combatant, speed: (mode) => ({ feet: RATES[mode], conditions: NO_CONDITIONS }) };
    return { ctx, combatant, flag: () => flags.remainingMovementFromLastAction };
}

describe('SHA-256', () => {
    it.each(['', 'abc', 'cosmere-advanced-encounters/free-strike:a', 'é'.repeat(100), 'x'.repeat(55), 'x'.repeat(64)])('égale node:crypto pour %j', (texte) => {
        expect(sha256Hex(texte)).toBe(createHash('sha256').update(texte, 'utf8').digest('hex'));
    });
});

describe('ce que le catalogue dit d’une action', () => {
    it('distance fixe', async () => {
        expect(await startMovement({ distance: { feet: 10 } }, contexte().ctx, SCOPE).done).toEqual({ mode: 'walk', feet: 10 });
    });

    it.each([
        [1, 25],
        [0.5, 12.5],
        [0.25, 6.25],
    ] as const)('rate %s : fraction de la vitesse du mode', async (rate, attendu) => {
        expect(await startMovement({ distance: { rate } }, contexte().ctx, SCOPE).done).toEqual({ mode: 'walk', feet: attendu });
    });

    it('mode : celui de l’entrée, sinon celui du jeton', async () => {
        expect(await startMovement({ distance: { rate: 1 } }, contexte({ tokenMode: 'swim' }).ctx, SCOPE).done).toEqual({ mode: 'swim', feet: 10 });
        expect(await startMovement({ distance: { rate: 0.5 }, mode: 'fly' }, contexte().ctx, SCOPE).done).toEqual({ mode: 'fly', feet: 20 });
    });

    it('ask : demande préremplie par la distance', async () => {
        const asker = vi.fn(() => 5);
        expect(await startMovement({ distance: { rate: 1 }, ask: true }, contexte().ctx, SCOPE, asker).done).toEqual({ mode: 'walk', feet: 5 });
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: 25 }));
    });

    it('ask et 0 pied : le montant est inconnu, demande à champ vide', async () => {
        const asker = vi.fn(() => 15);
        expect(await startMovement({ distance: { feet: 0 }, ask: true }, contexte().ctx, SCOPE, asker).done).toEqual({ mode: 'walk', feet: 15 });
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: null }));
    });

    it('fraction d’une vitesse que le mode n’a pas (blink) : à demander', async () => {
        const asker = vi.fn(() => null);
        const lance = startMovement({ distance: { rate: 1 } }, contexte({ tokenMode: 'blink' }).ctx, SCOPE, asker);
        expect(lance.asked).toBe(true);
        expect(await lance.done).toBeUndefined();
    });

    it('action sans déplacement connu : rien, sans demander', async () => {
        const { ctx, combatant } = contexte();
        const asker = vi.fn(() => 10);
        expect(await startMovement(undefined, ctx, SCOPE, asker).done).toBeUndefined();
        expect(asker).not.toHaveBeenCalled();
        expect(combatant.setFlag).not.toHaveBeenCalled();
    });
});

describe('budget', () => {
    it('drapeau absent : budget neuf', async () => {
        const { ctx, flag } = contexte();
        await startMovement({ distance: { feet: 10 } }, ctx, SCOPE).done;
        expect(flag()).toEqual({ walk: 10, swim: 0, fly: 0, blink: 0 });
    });

    it("ajoute au mode sans modifier l'objet du drapeau en place", async () => {
        const initial = { walk: 5, swim: 0, fly: 0, blink: 0 };
        const { ctx, flag } = contexte({ flag: initial });
        await startMovement({ distance: { feet: 10 } }, ctx, SCOPE).done;
        expect(initial).toEqual({ walk: 5, swim: 0, fly: 0, blink: 0 });
        expect(flag()).toEqual({ walk: 15, swim: 0, fly: 0, blink: 0 });
    });
});
