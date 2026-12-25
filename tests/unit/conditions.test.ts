import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { causeName, losses } from '@module/conditions';
import { endsWithTurn, onStateChange } from '@module/state-changes';
import { stubWorld, type World } from './ces';

let world: World;
beforeEach(() => {
    world = stubWorld();
});
afterEach(() => vi.unstubAllGlobals());

const acteur = (...statuses: string[]) => ({ uuid: 'Actor.a', name: 'Essai', statuses: new Set(statuses) });

describe('ce que les états prennent', () => {
    it.each([
        [[], 0, 0, ''],
        [['stunned'], 2, 1, 'stunned'],
        [['surprised'], 1, 1, 'surprised'],
        [['surprised', 'stunned'], 2, 1, 'stunned'],
        [['disoriented'], 0, 1, ''],
        [['unconscious'], 0, 0, ''],
    ] as const)('%j : %i action(s), %i réaction(s)', (statuses, actions, reactions, name) => {
        const found = losses(acteur(...statuses));
        expect([found.actions.count, found.reactions.count]).toEqual([actions, reactions]);
        expect(found.actions.name).toBe(name && `ÉTAT.${name}`);
    });

    it('réglage désactivé, ou combattant sans acteur : rien', () => {
        expect(losses(null).actions.count).toBe(0);
        world.settings.conditionsApplyToActions = false;
        expect(losses(acteur('stunned')).actions.count).toBe(0);
    });

    it('un effet sans état : son nom', () => {
        expect(causeName({ source: { uuid: 'e', label: 'Filet' }, label: '' })).toBe('Filet');
    });
});

describe('un état change en cours de rencontre', () => {
    const combattant = (id: string, actor: any, extra: any = {}) => ({
        id,
        actor,
        isBoss: true,
        isOwner: true,
        loseReactions: vi.fn(async () => undefined),
        returnConditionReactions: vi.fn(async () => undefined),
        recountConditions: vi.fn(async () => undefined),
        applyConditionsToMovement: vi.fn(async () => undefined),
        ...extra,
    });
    const change = (status: string, kind: string, extra: any = {}): any => ({
        actor: 'Actor.a',
        status,
        change: kind,
        before: { active: true, duration: { expiry: null }, start: { combatant: null } },
        after: { active: true },
        reason: { rule: 'manual' },
        user: 'moi',
        ...extra,
    });
    /** Un boss (deux combattants) et un autre personnage ; le tour du second combattant du boss est en cours. */
    function rencontre(...statuses: string[]) {
        const actor = acteur(...statuses);
        const [rapide, autre] = [combattant('r', actor), combattant('x', { ...acteur(), uuid: 'Actor.b' })];
        const combat: any = { combatant: { id: 'l' } };
        const lent = combattant('l', actor, { parent: combat });
        combat.combatants = [rapide, lent, autre];
        world.combats = [combat];
        return { rapide, lent, autre };
    }

    it('arrivée : réaction prise et déplacement réduit, chez ses combattants seulement', async () => {
        const { rapide, lent, autre } = rencontre('surprised');
        await onStateChange(change('surprised', 'applied'));
        for (const c of [rapide, lent]) {
            expect(c.loseReactions).toHaveBeenCalledTimes(1);
            expect(c.applyConditionsToMovement).toHaveBeenCalledTimes(1);
        }
        expect(autre.loseReactions).not.toHaveBeenCalled();
    });

    it('un état qui ne prend pas la réaction ne la prend pas ; un effet désactivé non plus', async () => {
        const { lent } = rencontre('slowed');
        await onStateChange(change('slowed', 'applied'));
        expect(lent.applyConditionsToMovement).toHaveBeenCalled();
        await onStateChange(change('stunned', 'applied', { after: { active: false } }));
        expect(lent.loseReactions).not.toHaveBeenCalled();
    });

    it('un effet réactivé agit comme une arrivée', async () => {
        const { lent } = rencontre('stunned');
        await onStateChange(change('stunned', 'resumed'));
        expect(lent.loseReactions).toHaveBeenCalled();
    });

    it('départ à la main : réaction rendue, sauf si un autre état la prend encore', async () => {
        let { lent } = rencontre();
        await onStateChange(change('stunned', 'removed', { after: null }));
        expect(lent.returnConditionReactions).toHaveBeenCalledTimes(1);
        ({ lent } = rencontre('disoriented'));
        await onStateChange(change('stunned', 'removed', { after: null }));
        expect(lent.returnConditionReactions).not.toHaveBeenCalled();
    });

    it('le départ d’un état qui ne la prend pas ne rend rien', async () => {
        const { lent } = rencontre();
        await onStateChange(change('prone', 'removed', { after: null }));
        expect(lent.returnConditionReactions).not.toHaveBeenCalled();
    });

    it('fin avec le tour : réaction gardée ; seul le tour déjà commencé est recompté', async () => {
        const { rapide, lent } = rencontre();
        await onStateChange(change('surprised', 'removed', { after: null, reason: { rule: 'surprised.turnEnd' } }));
        for (const c of [rapide, lent]) expect(c.returnConditionReactions).not.toHaveBeenCalled();
        expect(lent.recountConditions).toHaveBeenCalledTimes(1);
        expect(rapide.recountConditions).not.toHaveBeenCalled();
    });

    it('fin avec le tour, actions remises à zéro à un autre moment : rien', async () => {
        world.settings.refreshCombatantActionsWhen = 'roundStart';
        const { lent } = rencontre();
        await onStateChange(change('surprised', 'removed', { after: null, reason: { rule: 'surprised.turnEnd' } }));
        expect(lent.recountConditions).not.toHaveBeenCalled();
    });

    it.each([
        ['auteur du changement', 'moi', true, 1],
        ['autre joueur propriétaire', 'autre', true, 0],
        ['auteur sans droit sur le combattant', 'moi', false, 0],
    ])('sans MJ, %s : %s, droits %s, %i écriture', async (_cas, user, isOwner, count) => {
        world.activeGM = world.gmOnline = false;
        const { lent } = rencontre('stunned');
        lent.isOwner = isOwner;
        await onStateChange(change('stunned', 'applied', { user }));
        expect(lent.loseReactions).toHaveBeenCalledTimes(count);
    });

    it.each(['autre client', 'réglage désactivé'])('%s : rien', async (cas) => {
        const { lent } = rencontre('stunned');
        if (cas === 'autre client') world.activeGM = false;
        else world.settings.conditionsApplyToActions = false;
        await onStateChange(change('stunned', 'applied'));
        expect(lent.loseReactions).not.toHaveBeenCalled();
    });

    it.each([
        ['blessure mise en sommeil', { change: 'suspended', reason: { rule: 'injury.state' } }, true],
        ['blessure retirée', { change: 'removed', reason: { rule: 'injury.state' } }, false],
        ['durée finie avec son tour', { reason: { rule: 'duration' }, before: { duration: { expiry: 'turnEnd' }, start: { combatant: 'r' } } }, true],
        ['durée finie avec le tour d’un autre', { reason: { rule: 'duration' }, before: { duration: { expiry: 'turnEnd' }, start: { combatant: 'x' } } }, false],
        ['durée finie au début d’un tour', { reason: { rule: 'duration' }, before: { duration: { expiry: 'turnStart' }, start: { combatant: 'r' } } }, false],
        ['à la main', {}, false],
    ])('%s', (_nom, extra, attendu) => {
        expect(endsWithTurn(change('surprised', 'removed', extra), ['r', 'l'])).toBe(attendu);
    });
});
