import { beforeEach, describe, expect, it, vi } from 'vitest';
import { canWakeUp, offerWakeUp, offersWakeUp, resetWakeUp, wakeUp } from '@module/wake-up';

let settings: Record<string, unknown>;
let cards: boolean;
let messages: any[];

beforeEach(() => {
    resetWakeUp();
    settings = { conditionsApplyToActions: true };
    cards = false;
    messages = [];
    const g = globalThis as any;
    g.game = {
        settings: { get: (_scope: string, key: string) => settings[key] },
        i18n: { format: (key: string, data: any) => `${key} ${data.actor}`, localize: (key: string) => key },
        modules: { get: () => ({ active: cards }) },
        users: [
            { id: 'mj', isGM: true },
            { id: 'p1', isGM: false },
            { id: 'p2', isGM: false },
        ],
    };
    g.ui = { notifications: { warn: vi.fn() } };
    g.foundry = {
        CONST: { DOCUMENT_OWNERSHIP_LEVELS: { OWNER: 3 } },
        utils: { escapeHTML: (text: string) => text },
    };
    g.ChatMessage = {
        create: vi.fn(async (data: any) => void messages.push(data)),
        getSpeaker: () => ({ alias: 'x' }),
    };
});

function personnage({ type = 'character', unconscious = true, health = 0 } = {}) {
    const statuses = new Set<string>(unconscious ? ['unconscious', 'prone'] : []);
    const actor: any = {
        type,
        name: 'Essai',
        uuid: 'Actor.a1',
        isOwner: true,
        statuses,
        system: { resources: { hea: { value: health } } },
        testUserPermission: (user: any) => user.id === 'p1',
        toggleStatusEffect: vi.fn(async (status: string) => void statuses.delete(status)),
        update: vi.fn(async (data: any) => {
            actor.system.resources.hea.value = data['system.resources.hea.value'];
        }),
    };
    return actor;
}

describe('quand proposer de reprendre conscience', () => {
    it('un personnage joueur Unconscious ; pas un PNJ ni un conscient', () => {
        expect(canWakeUp(personnage())).toBe(true);
        expect(canWakeUp(personnage({ type: 'adversary' }))).toBe(false);
        expect(canWakeUp(personnage({ unconscious: false }))).toBe(false);
    });

    it('santé à 0 : toujours ; au-dessus de 0 : seulement sans Cosmere Advanced Cards (sa carte le propose)', () => {
        expect(offersWakeUp(personnage({ health: 0 }))).toBe(true);
        expect(offersWakeUp(personnage({ health: 4 }))).toBe(true);
        cards = true;
        expect(offersWakeUp(personnage({ health: 0 }))).toBe(true);
        expect(offersWakeUp(personnage({ health: 4 }))).toBe(false);
    });

    it('réglage des états désactivé : rien', () => {
        settings.conditionsApplyToActions = false;
        expect(offersWakeUp(personnage())).toBe(false);
    });
});

describe('le message de fin de tour', () => {
    it('chuchoté au MJ et aux propriétaires, avec le bouton', async () => {
        const actor = personnage();
        await offerWakeUp({ actor, name: 'Essai', token: null });
        expect(messages).toHaveLength(1);
        expect(messages[0].whisper).toEqual(['mj', 'p1']);
        expect(messages[0].content).toContain('class="cae-wake-up"');
        expect(messages[0].content).toContain('data-actor-uuid="Actor.a1"');
    });

    it('rien pour un PNJ', async () => {
        await offerWakeUp({ actor: personnage({ type: 'adversary' }), name: 'x' });
        expect(messages).toEqual([]);
    });
});

describe('le bouton', () => {
    it('santé à 0 : Unconscious retiré (Prone reste), puis santé à 1', async () => {
        const actor = personnage({ health: 0 });
        expect(await wakeUp(actor)).toBe(true);
        expect(actor.statuses.has('unconscious')).toBe(false);
        expect(actor.statuses.has('prone')).toBe(true);
        expect(actor.system.resources.hea.value).toBe(1);
        // Unconscious est retiré avant que la santé ne change
        expect(actor.toggleStatusEffect.mock.invocationCallOrder[0]).toBeLessThan(actor.update.mock.invocationCallOrder[0]);
    });

    it('santé au-dessus de 0 : elle ne change pas', async () => {
        const actor = personnage({ health: 6 });
        expect(await wakeUp(actor)).toBe(true);
        expect(actor.update).not.toHaveBeenCalled();
        expect(actor.system.resources.hea.value).toBe(6);
    });

    it('déjà conscient, non propriétaire ou effet qui reste : rien de plus', async () => {
        expect(await wakeUp(personnage({ unconscious: false }))).toBe(false);
        const autre = personnage();
        autre.isOwner = false;
        expect(await wakeUp(autre)).toBe(false);
        const tenace = personnage();
        tenace.toggleStatusEffect = vi.fn(async () => undefined);
        expect(await wakeUp(tenace)).toBe(false);
        expect(tenace.update).not.toHaveBeenCalled();
        expect((globalThis as any).ui.notifications.warn).toHaveBeenCalledTimes(1);
    });
});
