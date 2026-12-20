import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
    effectArrived,
    effectLeft,
    effectToggled,
    itemArrived,
    itemLeft,
    noteTurnEnd,
    TURN_END_WINDOW,
} from '@module/reaction-conditions';
import { KEEP_REACTION } from '@module/surprised';

let applies: boolean;
let refresh: string;
let combats: any[];

beforeEach(() => {
    vi.useFakeTimers();
    applies = true;
    refresh = 'turnStart';
    combats = [];
    const g = globalThis as any;
    g.game = {
        settings: { get: (_m: string, key: string) => (key === 'conditionsApplyToActions' ? applies : refresh) },
        combats,
    };
});
afterEach(() => vi.useRealTimers());

function acteur() {
    const actor: any = { documentName: 'Actor', effects: [] as any[], items: [] as any[] };
    actor.allApplicableEffects = function* () {
        yield* actor.effects;
        for (const item of actor.items) yield* item.effects.filter((e: any) => e.transfer);
    };
    return actor;
}

function effet(actor: any, status = 'surprised', extra: any = {}) {
    const effect: any = { statuses: new Set([status]), disabled: false, transfer: true, target: actor, ...extra };
    return effect;
}

/** Un effet posé directement sur le personnage. */
function direct(actor: any, status?: string, extra?: any) {
    const effect = effet(actor, status, extra);
    actor.effects.push(effect);
    return effect;
}

/** Un effet rangé dans un objet du personnage. */
function deObjet(actor: any, status?: string, extra: any = {}) {
    const item: any = { documentName: 'Item', parent: actor };
    const effect = effet(actor, status, extra);
    if (!effect.transfer) effect.target = item;
    item.effects = [effect];
    actor.items.push(item);
    return { item, effect };
}

function combattant(actor: any, current = false) {
    const c = {
        actor,
        applyConditionsOffTurn: vi.fn(async () => undefined),
        returnConditionReactions: vi.fn(async () => undefined),
        endSurprisedPenalty: vi.fn(async () => undefined),
    };
    if (!combats.length) combats.push({ combatants: [], combatant: null });
    combats[0].combatants.push(c);
    if (current) combats[0].combatant = c;
    return c;
}

describe('arrivée d’un état qui prend la réaction', () => {
    it('effet direct et effet d’objet transféré : la réaction est prise', () => {
        for (const pose of [(a: any) => direct(a), (a: any) => deObjet(a).effect]) {
            const actor = acteur();
            const c = combattant(actor);
            effectArrived(pose(actor));
            expect(c.applyConditionsOffTurn).toHaveBeenCalledWith(new Set(['surprised']));
        }
    });

    it('non transféré, créé désactivé, autre état ou réglage désactivé : rien', () => {
        const actor = acteur();
        const c = combattant(actor);
        effectArrived(deObjet(actor, 'surprised', { transfer: false }).effect);
        effectArrived(direct(actor, 'surprised', { disabled: true }));
        effectArrived(direct(actor, 'prone'));
        applies = false;
        effectArrived(direct(actor));
        expect(c.applyConditionsOffTurn).not.toHaveBeenCalled();
    });

    it('activation : prise ; désactivation : rendue', () => {
        const actor = acteur();
        const c = combattant(actor);
        const { effect } = deObjet(actor, 'stunned');
        effectToggled(effect, { disabled: false }, {});
        expect(c.applyConditionsOffTurn).toHaveBeenCalledTimes(1);
        effect.disabled = true;
        effectToggled(effect, { disabled: true }, {});
        expect(c.returnConditionReactions).toHaveBeenCalledTimes(1);
        effectToggled(effect, { name: 'x' }, {});
        expect(c.returnConditionReactions).toHaveBeenCalledTimes(1);
    });

    it('un objet ajouté puis retiré vaut son effet', () => {
        const actor = acteur();
        const c = combattant(actor);
        const { item } = deObjet(actor, 'disoriented');
        itemArrived(item);
        expect(c.applyConditionsOffTurn).toHaveBeenCalledTimes(1);
        actor.items.length = 0;
        itemLeft(item, {});
        expect(c.returnConditionReactions).toHaveBeenCalledTimes(1);
    });
});

describe('départ d’un état', () => {
    it('un autre état actif retire encore la réaction : rien n’est rendu', () => {
        const actor = acteur();
        const c = combattant(actor);
        const gone = direct(actor);
        deObjet(actor, 'disoriented');
        actor.effects.length = 0;
        effectLeft(gone, {});
        expect(c.returnConditionReactions).not.toHaveBeenCalled();
    });

    it('supprimer un effet désactivé ne rend rien', () => {
        const actor = acteur();
        const c = combattant(actor);
        effectLeft(effet(actor, 'surprised', { disabled: true }), {});
        expect(c.returnConditionReactions).not.toHaveBeenCalled();
    });

    it('retrait d’office : rien n’est rendu', () => {
        const actor = acteur();
        const c = combattant(actor);
        effectLeft(effet(actor), { [KEEP_REACTION]: true });
        expect(c.returnConditionReactions).not.toHaveBeenCalled();
    });

    it('à la fin du tour : la réaction reste prise ; plus tard : rendue', () => {
        const actor = acteur();
        const c = combattant(actor);
        const effect = effet(actor, 'surprised', { disabled: true });
        noteTurnEnd(actor);
        effectToggled(effect, { disabled: true }, {});
        expect(c.returnConditionReactions).not.toHaveBeenCalled();
        vi.advanceTimersByTime(TURN_END_WINDOW + 1);
        effectToggled(effect, { disabled: true }, {});
        expect(c.returnConditionReactions).toHaveBeenCalledTimes(1);
    });

    it('à la fin du tour, un autre état que Surprised rend la réaction', () => {
        const actor = acteur();
        const c = combattant(actor);
        noteTurnEnd(actor);
        effectLeft(effet(actor, 'stunned'), {});
        expect(c.returnConditionReactions).toHaveBeenCalledTimes(1);
    });

    it('boss : le second tour, déjà commencé, perd la pénalité de Surprised', () => {
        const actor = acteur();
        const first = combattant(actor);
        const second = combattant(actor, true);
        noteTurnEnd(actor);
        effectToggled(effet(actor, 'surprised', { disabled: true }), { disabled: true }, {});
        expect(second.endSurprisedPenalty).toHaveBeenCalledTimes(1);
        expect(first.endSurprisedPenalty).not.toHaveBeenCalled();
        expect(first.returnConditionReactions).not.toHaveBeenCalled();
    });

    it('boss : remise à zéro au round ou à la main, rien à corriger', () => {
        const actor = acteur();
        const second = combattant(actor, true);
        refresh = 'roundStart';
        noteTurnEnd(actor);
        effectLeft(effet(actor), {});
        expect(second.endSurprisedPenalty).not.toHaveBeenCalled();
    });
});
