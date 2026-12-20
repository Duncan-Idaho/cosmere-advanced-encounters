import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    endingSurprisedEffects,
    endSurprisedTurns,
    inTurnOrder,
    isSurpriseEnding,
    KEEP_REACTION,
    startSurprisedTurn,
    warnFastTurnWhileSurprised,
} from '@module/surprised';

let applies: boolean;
let messages: any[];
let warnings: string[];

beforeEach(() => {
    applies = true;
    messages = [];
    warnings = [];
    const g = globalThis as any;
    g.game = {
        settings: { get: () => applies },
        i18n: { format: (key: string, data: any) => `${key} ${data.actor}` },
        users: [{ id: 'mj', isGM: true }, { id: 'j', isGM: false }],
    };
    g.ui = { notifications: { warn: (message: string) => warnings.push(message) } };
    g.ChatMessage = {
        create: vi.fn(async (data: any) => void messages.push(data)),
        getSpeaker: () => ({ alias: 'x' }),
    };
    g.foundry = { utils: { escapeHTML: (text: string) => text } };
});

function acteur(surpris = true) {
    const effects = new Map<string, any>();
    const actor: any = {
        name: 'Essai',
        effects: Object.assign(effects, { filter: (f: any) => [...effects.values()].filter(f) }),
        deleteEmbeddedDocuments: vi.fn(async (_type: string, ids: string[]) => ids.forEach((id) => effects.delete(id))),
        get statuses() {
            return new Set([...effects.values()].flatMap((e) => [...e.statuses]));
        },
    };
    if (surpris) effects.set('e1', { id: 'e1', statuses: new Set(['surprised']) });
    return actor;
}

function combattant(id: string, actor: any, extra: any = {}) {
    const flags: Record<string, unknown> = {};
    return {
        id,
        actor,
        isBoss: false,
        hidden: false,
        getFlag: (_scope: string, key: string) => flags[key],
        update: vi.fn(async (data: any) => void Object.assign(flags, data.flags['cosmere-advanced-encounters'])),
        ...extra,
    };
}

const combat = (...combatants: any[]) => ({ combatants }) as any;

describe('Surprised à la fin du tour', () => {
    it('présent au début du tour : retiré, réaction non rendue, un message', async () => {
        const actor = acteur();
        const c = combattant('c1', actor);
        await startSurprisedTurn(c);
        await endSurprisedTurns(combat(c), null);
        expect(actor.effects.size).toBe(0);
        expect(actor.deleteEmbeddedDocuments).toHaveBeenCalledWith('ActiveEffect', ['e1'], { [KEEP_REACTION]: true });
        expect(messages).toHaveLength(1);
        await endSurprisedTurns(combat(c), null);
        expect(messages).toHaveLength(1);
    });

    it('le tour en cours ne finit pas', async () => {
        const actor = acteur();
        const c = combattant('c1', actor);
        await startSurprisedTurn(c);
        await endSurprisedTurns(combat(c), 'c1');
        expect(actor.effects.size).toBe(1);
    });

    it('reçu pendant le tour, même après avoir été retiré : reste', async () => {
        const actor = acteur(false);
        const c = combattant('c1', actor);
        await startSurprisedTurn(c);
        actor.effects.set('e2', { id: 'e2', statuses: new Set(['surprised']) });
        await endSurprisedTurns(combat(c), null);
        expect(actor.effects.size).toBe(1);
        expect(messages).toHaveLength(0);

        await startSurprisedTurn(c);
        actor.effects.delete('e2');
        actor.effects.set('e3', { id: 'e3', statuses: new Set(['surprised']) });
        await endSurprisedTurns(combat(c), null);
        expect(actor.effects.size).toBe(1);
    });

    it('boss : deux combattants, un acteur, un seul message', async () => {
        const actor = acteur();
        const fast = combattant('rapide', actor);
        const slow = combattant('lent', actor);
        await startSurprisedTurn(fast);
        await endSurprisedTurns(combat(fast, slow), 'lent');
        await startSurprisedTurn(slow);
        await endSurprisedTurns(combat(fast, slow), null);
        expect(actor.effects.size).toBe(0);
        expect(messages).toHaveLength(1);
    });

    it('au début du tour suivant du même acteur, l’état qui part ne compte plus et n’est pas noté', async () => {
        const actor = acteur();
        const fast = combattant('rapide', actor);
        const slow = combattant('lent', actor);
        await startSurprisedTurn(fast);
        const ending = endingSurprisedEffects(combat(fast, slow), 'lent');
        expect(isSurpriseEnding(actor, ending)).toBe(true);
        await startSurprisedTurn(slow, ending);
        expect(slow.update).not.toHaveBeenCalled();

        actor.effects.set('e2', { id: 'e2', statuses: new Set(['surprised']) });
        expect(isSurpriseEnding(actor, ending)).toBe(false);
    });

    it('combattant caché : message au seul MJ', async () => {
        const c = combattant('c1', acteur(), { hidden: true });
        await startSurprisedTurn(c);
        await endSurprisedTurns(combat(c), null);
        expect(messages[0].whisper).toEqual(['mj']);
    });

    it('réglage désactivé : rien', async () => {
        const actor = acteur();
        const c = combattant('c1', actor);
        await startSurprisedTurn(c);
        applies = false;
        await endSurprisedTurns(combat(c), null);
        await startSurprisedTurn(c);
        applies = true;
        await endSurprisedTurns(combat(c), null);
        expect(actor.effects.size).toBe(1);
        expect(messages).toHaveLength(0);
    });

    it("les changements de tour se traitent dans l'ordre, même après une erreur", async () => {
        const done: number[] = [];
        const failed = inTurnOrder(async () => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            done.push(1);
            throw new Error('panne');
        });
        const next = inTurnOrder(async () => void done.push(2));
        await expect(failed).rejects.toThrow('panne');
        await next;
        expect(done).toEqual([1, 2]);
    });
});

describe('Surprised venu d’un objet', () => {
    const avecObjet = (actor: any) => {
        const objet = { id: 'e1', statuses: new Set(['surprised']), disabled: false };
        actor.allApplicableEffects = function* () {
            yield* actor.effects.values();
            yield objet;
        };
        return actor;
    };

    it('le direct qui part ne finit pas la surprise, et l’objet n’est ni noté ni retiré', async () => {
        const actor = avecObjet(acteur());
        const fast = combattant('rapide', actor);
        const slow = combattant('lent', actor);
        await startSurprisedTurn(fast);
        const ending = endingSurprisedEffects(combat(fast, slow), 'lent');
        expect(isSurpriseEnding(actor, ending)).toBe(false);

        const seul = avecObjet(acteur(false));
        const c = combattant('c1', seul);
        await startSurprisedTurn(c);
        expect(c.update).not.toHaveBeenCalled();
    });
});

describe('avertissement du tour rapide', () => {
    it('Surprised : averti ; boss, sans l’état ou réglage désactivé : rien', () => {
        warnFastTurnWhileSurprised(combattant('c1', acteur(false)));
        warnFastTurnWhileSurprised(combattant('c2', acteur(), { isBoss: true }));
        applies = false;
        warnFastTurnWhileSurprised(combattant('c3', acteur()));
        expect(warnings).toEqual([]);
        applies = true;
        warnFastTurnWhileSurprised(combattant('c4', acteur()));
        expect(warnings).toHaveLength(1);
    });
});
