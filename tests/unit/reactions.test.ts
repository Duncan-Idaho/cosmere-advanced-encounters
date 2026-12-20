import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getRemainingReactions, useOrdinaryReaction } from '@module/action-rules/reactions';
import { ActionGroup, UsedAction } from '@module/documents/used-action';

let pull: boolean;

beforeEach(() => {
    pull = true;
    (globalThis as any).game = { settings: { get: () => pull } };
});

/** Combattant réduit à ce que les réactions lisent et écrivent. */
function combattant(groups: ActionGroup[]) {
    const used: UsedAction[] = [];
    return {
        used,
        reactionsAvailable: groups,
        actionsWritten: vi.fn(async () => {}),
        pullActionsFromFlags: vi.fn(async () => {}),
        useReaction: vi.fn(async (reaction: UsedAction, name: string) => {
            groups.find((group) => group.name === name)!.useAction(reaction);
            used.push(reaction);
            return true;
        }),
    } as any;
}

const base = (remaining = 1) => new ActionGroup(1, 'base', remaining);
const reserve = () => new ActionGroup(1, 'garde', 1, 'essai.garde');

describe('getRemainingReactions', () => {
    it('compte les réactions ordinaires, sans les réservées', () => {
        expect(getRemainingReactions(combattant([base(), reserve()]))).toBe(1);
        expect(getRemainingReactions(combattant([base(0), reserve()]))).toBe(0);
    });

    it('décompte absent : null', () => {
        expect(getRemainingReactions(combattant([]))).toBeNull();
        expect(getRemainingReactions(combattant([reserve()]))).toBeNull();
    });
});

describe('useReaction', () => {
    it('décompte une réaction ordinaire sous le nom donné', async () => {
        const c = combattant([reserve(), base()]);
        await expect(useOrdinaryReaction(c, { name: 'Essai' })).resolves.toBe(true);
        expect(c.used).toEqual([new UsedAction(1, 'Essai', 'base')]);
        expect(getRemainingReactions(c)).toBe(0);
        expect(c.reactionsAvailable[0].remaining).toBe(1);
    });

    it.each([
        ['plus de réaction ordinaire, une réservée restante', () => [base(0), reserve()]],
        ['décompte absent', () => []],
    ])('%s : false, rien n’est écrit', async (_cas, groups) => {
        const c = combattant(groups());
        await expect(useOrdinaryReaction(c, { name: 'Essai' })).resolves.toBe(false);
        expect(c.useReaction).not.toHaveBeenCalled();
    });

    it('réglage « Pull actions from chat » désactivé : false, rien n’est écrit', async () => {
        pull = false;
        const c = combattant([base()]);
        await expect(useOrdinaryReaction(c, { name: 'Essai' })).resolves.toBe(false);
        expect(c.useReaction).not.toHaveBeenCalled();
    });

    it('deux appels simultanés ne prennent qu’une réaction', async () => {
        const c = combattant([base()]);
        const results = await Promise.all([useOrdinaryReaction(c, { name: 'a' }), useOrdinaryReaction(c, { name: 'b' })]);
        expect(results).toEqual([true, false]);
    });

    it('écriture refusée : l’erreur remonte et l’état enregistré est relu', async () => {
        const c = combattant([base()]);
        c.useReaction.mockRejectedValue(new Error('refusé'));
        await expect(useOrdinaryReaction(c, { name: 'Essai' })).rejects.toThrow('refusé');
        expect(c.pullActionsFromFlags).toHaveBeenCalled();
    });

    it('refuse un nom vide', async () => {
        await expect(useOrdinaryReaction(combattant([base()]), { name: '' })).rejects.toThrow('name');
    });
});
