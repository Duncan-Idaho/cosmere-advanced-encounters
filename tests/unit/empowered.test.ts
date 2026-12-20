import { beforeEach, describe, expect, it, vi } from 'vitest';
import { refillAtCombatStart, refillAtTurnStart } from '@module/empowered';

let applies: boolean;
let messages: any[];

beforeEach(() => {
    applies = true;
    messages = [];
    const g = globalThis as any;
    g.game = {
        settings: { get: () => applies },
        i18n: { format: (key: string, data: any) => `${key} ${data.actors}` },
    };
    g.ChatMessage = { create: vi.fn(async (data: any) => void messages.push(data)) };
    g.foundry = { utils: { escapeHTML: (text: string) => text } };
});

function acteur(value: number, max: number | undefined, empowered = true) {
    const actor: any = {
        name: 'Essai',
        statuses: new Set(empowered ? ['empowered'] : []),
        system: { resources: { inv: { value, max: max === undefined ? undefined : { value: max } } } },
        update: vi.fn(async (data: any) => {
            actor.system.resources.inv.value = data['system.resources.inv.value'];
        }),
    };
    return actor;
}

const combattant = (actor: any, name = 'Essai') => ({ name, actor });

describe('Empowered : début de tour', () => {
    it('remplit l\'investiture à 1/5 et le dit', async () => {
        const actor = acteur(1, 5);
        await refillAtTurnStart(combattant(actor));
        expect(actor.update).toHaveBeenCalledOnce();
        expect(actor.update).toHaveBeenCalledWith({ 'system.resources.inv.value': 5 });
        expect(messages).toHaveLength(1);
    });
    it('ne fait rien sans l\'état', async () => {
        const actor = acteur(1, 5, false);
        await refillAtTurnStart(combattant(actor));
        expect(actor.update).not.toHaveBeenCalled();
        expect(messages).toHaveLength(0);
    });
    it('ne fait rien si elle est pleine ou sans maximum', async () => {
        const pleine = acteur(5, 5);
        const sans = acteur(0, 0);
        await refillAtTurnStart(combattant(pleine));
        await refillAtTurnStart(combattant(sans));
        expect(pleine.update).not.toHaveBeenCalled();
        expect(sans.update).not.toHaveBeenCalled();
        expect(messages).toHaveLength(0);
    });
    it('ne fait rien avec le réglage coupé', async () => {
        applies = false;
        const actor = acteur(0, 5);
        await refillAtTurnStart(combattant(actor));
        expect(actor.update).not.toHaveBeenCalled();
    });
});

describe('Empowered : lancement de la rencontre', () => {
    it('remplit chaque acteur une fois, un seul message', async () => {
        const a = acteur(0, 5);
        const b = acteur(2, 4);
        const autre = acteur(0, 5, false);
        const combat = { combatants: [combattant(a, 'A'), combattant(a, 'A bis'), combattant(b, 'B'), combattant(autre)] };
        await refillAtCombatStart(combat);
        expect(a.update).toHaveBeenCalledOnce();
        expect(b.update).toHaveBeenCalledOnce();
        expect(autre.update).not.toHaveBeenCalled();
        expect(messages).toHaveLength(1);
        expect(messages[0].content).toContain('A, B');
    });
    it('rien à dire si personne n\'est rempli, ou réglage coupé', async () => {
        await refillAtCombatStart({ combatants: [combattant(acteur(5, 5))] });
        expect(messages).toHaveLength(0);
        applies = false;
        const a = acteur(0, 5);
        await refillAtCombatStart({ combatants: [combattant(a)] });
        expect(a.update).not.toHaveBeenCalled();
    });
});
