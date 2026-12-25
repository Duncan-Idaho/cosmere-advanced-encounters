import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { standUp, standUpButton } from '@module/stand-up';
import { stubWorld, type World } from './ces';

let world: World;
let hooks: Map<number, (item: any) => void>;
beforeEach(() => {
    world = stubWorld();
    hooks = new Map();
    let next = 0;
    vi.stubGlobal('Hooks', {
        on: (_name: string, fn: any) => (hooks.set(++next, fn), next),
        off: (_name: string, id: number) => hooks.delete(id),
    });
});
afterEach(() => vi.unstubAllGlobals());

const ACTION = { uuid: 'Actor.a.Item.s', system: { id: 'ces-stand-up' } };

function combattant({ statuses = ['prone'], action = true, ...extra }: any = {}) {
    const actor: any = {
        uuid: 'Actor.a',
        name: 'Essai',
        statuses: new Set(statuses),
        items: action ? [ACTION] : [],
        useItem: vi.fn(async (item: any) => hooks.forEach((fn) => fn(item))),
        ...extra.actor,
    };
    return { isOwner: true, parent: { started: true }, ...extra, actor };
}
/** Le socle permet « Se relever » à terre, sauf un état qui interdit tout déplacement. */
const permise = () => {
    world.ces.usable.mockImplementation((actor: any) => ({ allowed: actor.statuses.has('prone') && !actor.statuses.has('restrained'), by: null }) as any);
};

describe('bouton « se relever »', () => {
    beforeEach(permise);

    it('à terre, avec l’action permise', () => {
        expect(standUpButton(combattant())).toBe('ready');
        expect(standUpButton(combattant({ statuses: [] }))).toBeUndefined();
        expect(standUpButton(combattant({ statuses: ['prone', 'restrained'] }))).toBeUndefined();
    });

    it('sans l’action : dit qu’elle manque, sauf quand se relever est impossible', () => {
        expect(standUpButton(combattant({ action: false }))).toBe('missing');
        expect(standUpButton(combattant({ action: false, statuses: [] }))).toBeUndefined();
        expect(standUpButton(combattant({ action: false, statuses: ['prone', 'restrained'] }))).toBeUndefined();
        expect(standUpButton(combattant({ action: false, statuses: ['prone', 'unconscious'] }))).toBeUndefined();
    });

    it('pas sans droits, hors rencontre lancée ou réglage désactivé', () => {
        expect(standUpButton(combattant({ isOwner: false }))).toBeUndefined();
        expect(standUpButton(combattant({ parent: { started: false } }))).toBeUndefined();
        world.settings.conditionsApplyToActions = false;
        expect(standUpButton(combattant())).toBeUndefined();
    });
});

describe('clic sur « se relever »', () => {
    beforeEach(permise);

    it('utilise l’action du personnage ; le socle fait le reste', async () => {
        const c = combattant();
        expect(await standUp(c)).toBe(true);
        expect(c.actor.useItem).toHaveBeenCalledWith(ACTION);
        expect(world.ces.rules.run).not.toHaveBeenCalled();
        expect(hooks.size).toBe(0);
    });

    it('sans l’action : le dit, n’utilise rien', async () => {
        const c = combattant({ action: false });
        expect(await standUp(c)).toBe(false);
        expect(world.warnings[0]).toContain('noStandUpAction');
        expect(c.actor.useItem).not.toHaveBeenCalled();
    });

    it('Prone porté par un objet : le dit, l’action n’est pas perdue', async () => {
        const c = combattant({ actor: { fromItem: true } });
        expect(await standUp(c)).toBe(false);
        expect(world.warnings[0]).toContain('cannotStandUp');
        expect(c.actor.useItem).not.toHaveBeenCalled();
    });

    it('règle en manuel : jouée par le clic, sauf si le module de cartes en fait un bouton', async () => {
        world.ces.rules.mode.mockReturnValue('manual');
        await standUp(combattant());
        expect(world.ces.rules.run).toHaveBeenCalledWith({ rule: 'action.use', actor: 'Actor.a', data: { item: ACTION.uuid, targets: [] } });
        world.modules['cosmere-advanced-cards'] = { active: true };
        await standUp(combattant());
        expect(world.ces.rules.run).toHaveBeenCalledTimes(1);
    });

    it('usage refusé par un module : la règle n’est pas jouée', async () => {
        world.ces.rules.mode.mockReturnValue('manual');
        expect(await standUp(combattant({ actor: { useItem: vi.fn(async () => null) } }))).toBe(false);
        expect(world.ces.rules.run).not.toHaveBeenCalled();
    });

    it('deux clics : une seule utilisation', async () => {
        const c = combattant();
        expect(await Promise.all([standUp(c), standUp(c)])).toEqual([true, false]);
        expect(c.actor.useItem).toHaveBeenCalledTimes(1);
    });
});
