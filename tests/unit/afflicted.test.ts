import { beforeEach, describe, expect, it, vi } from 'vitest';
import { afflictedAtTurnEnd, parseAfflictedDamage } from '@module/afflicted';

describe('Afflicted : lecture des dégâts', () => {
    it.each([
        ['Afflicted [1d4 vital]', '1d4', 'vital'],
        ['Afflicted [[/r 1d4]] Vital', '1d4', 'vital'],
        ['Afflicted [[damage 1d4 Vital average]]', '1d4', 'vital'],
        ['<p>Afflicted [2d6 + 1 energy]</p>', '2d6+1', 'energy'],
        ['Afflicted [3 keen]', '3', 'keen'],
    ])('%s', (text, formula, damageType) => {
        expect(parseAfflictedDamage(text)).toEqual({ formula, damageType });
    });

    it.each(['Afflicted', 'Afflicted [vital damage equal to 3 + your ranks in Survival]', 'Afflicted [1d4]', ''])(
        'illisible : %s',
        (text) => expect(parseAfflictedDamage(text)).toBeUndefined(),
    );
});

let on: boolean;
let messages: any[];
let rolls: any[];

beforeEach(() => {
    on = true;
    messages = [];
    rolls = [];
    const g = globalThis as any;
    class DamageRoll {
        constructor(public formula: string, public data: any, public options: any) {
            rolls.push(this);
        }
        evaluate = vi.fn(async () => this);
    }
    g.game = { settings: { get: () => on }, i18n: { format: (k: string, d: any) => `${k} ${d.effect}` }, user: { id: 'u' } };
    g.CONFIG = { Dice: { rolls: [DamageRoll] } };
    g.ChatMessage = { create: vi.fn(async (d: any) => void messages.push(d)), getSpeaker: () => ({}) };
    g.foundry = { utils: { escapeHTML: (t: string) => t } };
});

const effect = (name: string, extra: object = {}) => ({ name, statuses: new Set(['afflicted']), disabled: false, ...extra });
const combatant = (effects: any[]) => ({
    name: 'Essai',
    actor: { name: 'Essai', effects: effects, getRollData: () => ({}) },
});

describe('Afflicted : fin de tour', () => {
    it('un effet lisible : un jet et une carte', async () => {
        await afflictedAtTurnEnd(combatant([effect('Afflicted [1d4 vital]')]));
        expect(rolls).toHaveLength(1);
        expect(rolls[0].formula).toBe('1d4');
        expect(rolls[0].options.damageType).toBe('vital');
        expect(messages).toHaveLength(1);
        expect(messages[0].rolls).toHaveLength(1);
    });

    it('deux effets : deux jets séparés', async () => {
        await afflictedAtTurnEnd(combatant([effect('Afflicted [1d4 vital]'), effect('Afflicted [2d6 energy]')]));
        expect(rolls.map((r) => r.formula)).toEqual(['1d4', '2d6']);
        expect(messages).toHaveLength(2);
    });

    it('effet illisible : rappel, aucun dégât', async () => {
        await afflictedAtTurnEnd(combatant([effect('Afflicted')]));
        expect(rolls).toHaveLength(0);
        expect(messages).toHaveLength(1);
        expect(messages[0].rolls).toBeUndefined();
    });

    it('effet désactivé ou sans Afflicted : rien', async () => {
        await afflictedAtTurnEnd(combatant([effect('Afflicted [1d4 vital]', { disabled: true }), { name: 'x [1d4 vital]', statuses: new Set(), disabled: false }]));
        expect(messages).toHaveLength(0);
    });

    it('réglage coupé : rien', async () => {
        on = false;
        await afflictedAtTurnEnd(combatant([effect('Afflicted [1d4 vital]')]));
        expect(messages).toHaveLength(0);
    });
});
