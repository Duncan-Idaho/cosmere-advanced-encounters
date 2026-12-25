import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { allowFastTurn, checkForbiddenAction, fastTurnLost, slowDownBeforeTurn } from '@module/turn-states';
import { stubWorld, type World } from './ces';

let world: World;
beforeEach(() => {
    world = stubWorld();
});
afterEach(() => vi.unstubAllGlobals());

const acteur = (...statuses: string[]) => ({ uuid: 'Actor.a', name: 'Essai', statuses: new Set(statuses) });
const action = (id: string) => ({ name: 'Action', system: { id } });

describe('tour rapide interdit', () => {
    it.each(['surprised', 'unconscious'])('%s : averti, avec sa raison ; refusé seulement avec « block »', (status) => {
        const c: any = { isBoss: false, actor: acteur('prone', status) };
        expect(allowFastTurn(c)).toBe(true);
        expect(world.warnings[0]).toContain(`"reason":"ÉTAT.${status}"`);
        world.settings.checkActionUsability = 'block';
        expect(allowFastTurn(c)).toBe(false);
        world.settings.checkActionUsability = 'none';
        expect(allowFastTurn(c)).toBe(true);
        expect(world.warnings).toHaveLength(3);
    });

    it('sans interdit, ou réglage des états désactivé : rien', () => {
        world.settings.checkActionUsability = 'block';
        expect(allowFastTurn({ actor: acteur('stunned') })).toBe(true);
        world.settings.conditionsApplyToActions = false;
        expect(allowFastTurn({ actor: acteur('unconscious') })).toBe(true);
        expect(world.warnings).toEqual([]);
    });

    it('un boss perd sa ligne rapide seulement', () => {
        const rapide: any = { isBoss: true, turnSpeed: 'fast', actor: acteur('surprised') };
        expect(fastTurnLost(rapide)).toBe('ÉTAT.surprised');
        expect(fastTurnLost({ ...rapide, turnSpeed: 'slow' })).toBeUndefined();
        expect(fastTurnLost({ ...rapide, actor: acteur() })).toBeUndefined();
        expect(fastTurnLost({ ...rapide, isBoss: false })).toBeUndefined();
    });
});

describe('tour lent d’office', () => {
    const combattant = (actor: any, extra: any = {}) => ({
        actor,
        isBoss: false,
        activated: false,
        turnSpeed: 'fast',
        setTurnSpeed: vi.fn(async () => undefined),
        ...extra,
    });

    it('qui n’a pas joué passe en tour lent ; pas qui a joué, joue, est lent, est boss ou n’a rien', async () => {
        const actor = acteur('surprised');
        const passent = [combattant(actor), combattant(acteur('unconscious'))];
        const restent = [
            combattant(actor, { activated: true }),
            combattant(actor, { isBoss: true }),
            combattant(actor, { turnSpeed: 'slow' }),
            combattant(actor, { id: 'c', parent: { combatant: { id: 'c' } } }),
            combattant(acteur('stunned')),
        ];
        await slowDownBeforeTurn([...passent, ...restent]);
        for (const c of passent) expect(c.setTurnSpeed).toHaveBeenCalledWith('slow');
        for (const c of restent) expect(c.setTurnSpeed).not.toHaveBeenCalled();
    });

    it('réglage désactivé : rien', async () => {
        world.settings.conditionsApplyToActions = false;
        const c = combattant(acteur('surprised'));
        await slowDownBeforeTurn([c]);
        expect(c.setTurnSpeed).not.toHaveBeenCalled();
    });
});

describe('action interdite par un état', () => {
    const inconscient = acteur('unconscious');

    it('permise par le socle : rien', () => {
        world.settings.checkActionUsability = 'block';
        expect(checkForbiddenAction(inconscient, action('permise'))).toBe(true);
        expect(checkForbiddenAction(acteur(), action('autre'))).toBe(true);
        expect(world.warnings).toEqual([]);
    });

    it('interdite : avertie avec « warn », refusée avec « block », libre avec « none »', () => {
        expect(checkForbiddenAction(inconscient, action('autre'))).toBe(true);
        expect(world.warnings).toHaveLength(1);
        world.settings.checkActionUsability = 'block';
        expect(checkForbiddenAction(inconscient, action('autre'))).toBe(false);
        expect(world.warnings).toHaveLength(2);
        world.settings.checkActionUsability = 'none';
        expect(checkForbiddenAction(inconscient, action('autre'))).toBe(true);
        expect(world.warnings).toHaveLength(2);
    });

    it('réglage des états désactivé : rien', () => {
        world.settings.checkActionUsability = 'block';
        world.settings.conditionsApplyToActions = false;
        expect(checkForbiddenAction(inconscient, action('autre'))).toBe(true);
        expect(world.warnings).toEqual([]);
    });
});
