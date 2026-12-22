import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
    allowedWhileUnconscious,
    allowFastTurn,
    checkUnconsciousAction,
    fastTurnLost,
    getForbiddingStatus,
    slowDownBeforeTurn,
    slowDownCombat,
    UNCONSCIOUS_ALLOWED,
} from '@module/turn-states';

// Aucun identifiant du contenu en clair : deux identifiants d'essai reçoivent les empreintes permises.
vi.mock('@module/movement/sha256', async (importOriginal) => {
    const real = await importOriginal<typeof import('@module/movement/sha256')>();
    const prefix = 'cosmere-advanced-encounters/unconscious:';
    const fakes: Record<string, string> = {
        [`${prefix}essai-permis-1`]: '5eb985afd04fa71b9dd53efbea01451eb34b3e1df1f4b14b5effecbe6e372912',
        [`${prefix}essai-permis-2`]: '0e86b81676ecf4ab89282444e499070414a560fd9cafe5310e017ca07c43abe2',
    };
    return { ...real, sha256Hex: (text: string) => fakes[text] ?? real.sha256Hex(text) };
});

let settings: Record<string, unknown>;
let warnings: string[];
let combats: any[];

beforeEach(() => {
    settings = { conditionsApplyToActions: true, checkActionUsability: 'warn' };
    warnings = [];
    combats = [];
    const g = globalThis as any;
    g.game = {
        settings: { get: (_scope: string, key: string) => settings[key] },
        i18n: { format: (key: string, data: any) => `${key} ${data.actor} ${data.actionName ?? ''}`.trim() },
        get combats() {
            return combats;
        },
    };
    g.ui = { notifications: { warn: (message: string) => warnings.push(message) } };
});

const acteur = (...statuses: string[]) => ({ name: 'Essai', statuses: new Set(statuses) });
const action = (id: string) => ({ name: 'Action', system: { id } });

describe('empreintes des actions permises à Unconscious', () => {
    it('deux empreintes, aucun identifiant en clair', () => {
        expect(UNCONSCIOUS_ALLOWED.size).toBe(2);
        for (const fingerprint of UNCONSCIOUS_ALLOWED) expect(fingerprint).toMatch(/^[0-9a-f]{64}$/);
    });

    it('reconnaît l’identifiant par son empreinte', () => {
        for (const id of ['essai-permis-1', 'essai-permis-2']) expect(allowedWhileUnconscious(action(id))).toBe(true);
        expect(allowedWhileUnconscious(action('strike'))).toBe(false);
        expect(allowedWhileUnconscious({ name: 'sans identifiant' })).toBe(false);
    });
});

describe('tour rapide interdit', () => {
    it.each(['surprised', 'unconscious'])('%s : averti ; refusé seulement avec « block »', (status) => {
        const c: any = { isBoss: false, actor: acteur(status) };
        expect(allowFastTurn(c)).toBe(true);
        expect(warnings).toHaveLength(1);
        expect(warnings[0]).toContain(`${status}FastTurn`);
        settings.checkActionUsability = 'block';
        expect(allowFastTurn(c)).toBe(false);
        expect(warnings).toHaveLength(2);
        // L'avertissement existait déjà sans réglage : « none » le laisse
        settings.checkActionUsability = 'none';
        expect(allowFastTurn(c)).toBe(true);
        expect(warnings).toHaveLength(3);
    });

    it('sans l’état ou réglage des états désactivé : rien', () => {
        expect(allowFastTurn({ isBoss: false, actor: acteur() })).toBe(true);
        settings.checkActionUsability = 'block';
        settings.conditionsApplyToActions = false;
        expect(allowFastTurn({ isBoss: false, actor: acteur('unconscious') })).toBe(true);
        expect(warnings).toEqual([]);
    });

    it('un boss perd son tour rapide : la ligne rapide est marquée, son activation avertit ou est refusée', () => {
        const rapide: any = { isBoss: true, turnSpeed: 'fast', actor: acteur('surprised') };
        const lent: any = { isBoss: true, turnSpeed: 'slow', actor: acteur('surprised') };
        expect(fastTurnLost(rapide)).toBe('surprised');
        expect(fastTurnLost(lent)).toBeUndefined();
        expect(fastTurnLost({ ...rapide, actor: acteur() })).toBeUndefined();
        expect(fastTurnLost({ ...rapide, isBoss: false })).toBeUndefined();
        expect(allowFastTurn(rapide)).toBe(true);
        expect(warnings).toHaveLength(1);
        settings.checkActionUsability = 'block';
        expect(allowFastTurn(rapide)).toBe(false);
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

    it('avant d’avoir joué : tour lent ; après, un boss, déjà lent : rien', async () => {
        const actor = acteur('surprised');
        const avant = combattant(actor);
        const apres = combattant(actor, { activated: true });
        const boss = combattant(actor, { isBoss: true });
        const lent = combattant(actor, { turnSpeed: 'slow' });
        const enCours = combattant(actor, { id: 'c', parent: { combatant: { id: 'c' } } });
        const autre = combattant(acteur('surprised'));
        combats = [{ combatants: [avant, apres, boss, lent, autre, enCours] }];
        await slowDownBeforeTurn(actor);
        expect(avant.setTurnSpeed).toHaveBeenCalledWith('slow');
        for (const c of [apres, boss, lent, autre, enCours]) expect(c.setTurnSpeed).not.toHaveBeenCalled();
    });

    it('début de round : tous ceux qui ont encore l’état et n’ont pas joué passent en tour lent', async () => {
        const un = combattant(acteur('surprised'));
        const deux = combattant(acteur('unconscious'));
        const sain = combattant(acteur());
        const boss = combattant(acteur('surprised'), { isBoss: true });
        await slowDownCombat({ combatants: [un, deux, sain, boss] });
        expect(un.setTurnSpeed).toHaveBeenCalledWith('slow');
        expect(deux.setTurnSpeed).toHaveBeenCalledWith('slow');
        expect(sain.setTurnSpeed).not.toHaveBeenCalled();
        expect(boss.setTurnSpeed).not.toHaveBeenCalled();
    });

    it('Unconscious aussi ; sans état ou réglage désactivé : rien', async () => {
        const actor = acteur('unconscious');
        const c = combattant(actor);
        combats = [{ combatants: [c] }];
        await slowDownBeforeTurn(actor);
        expect(c.setTurnSpeed).toHaveBeenCalledTimes(1);
        const sain = acteur();
        const d = combattant(sain);
        combats = [{ combatants: [d] }];
        await slowDownBeforeTurn(sain);
        settings.conditionsApplyToActions = false;
        await slowDownBeforeTurn(actor);
        expect(d.setTurnSpeed).not.toHaveBeenCalled();
        expect(c.setTurnSpeed).toHaveBeenCalledTimes(1);
    });
});

describe('getForbiddingStatus', () => {
    it.each(['none', 'warn', 'block'])('dit l’état qui interdit, sans avertir, quel que soit le réglage (%s)', (usability) => {
        settings.checkActionUsability = usability;
        expect(getForbiddingStatus(acteur('prone', 'unconscious'), action('strike'))).toBe('unconscious');
        expect(getForbiddingStatus(acteur('unconscious'), action('essai-permis-1'))).toBeNull();
        expect(getForbiddingStatus(acteur('surprised'), action('strike'))).toBeNull();
        expect(getForbiddingStatus(undefined, action('strike'))).toBeNull();
        expect(warnings).toEqual([]);
    });

    it('réglage des états désactivé : aucun', () => {
        settings.conditionsApplyToActions = false;
        expect(getForbiddingStatus(acteur('unconscious'), action('strike'))).toBeNull();
    });
});

describe('Unconscious et les actions', () => {
    const inconscient = acteur('unconscious');
    const [permise1, permise2] = ['essai-permis-1', 'essai-permis-2'].map(action);

    it('les deux actions permises passent sans rien dire', () => {
        settings.checkActionUsability = 'block';
        expect(checkUnconsciousAction(inconscient, permise1)).toBe(true);
        expect(checkUnconsciousAction(inconscient, permise2)).toBe(true);
        expect(warnings).toEqual([]);
    });

    it('une autre action : avertie avec « warn », refusée avec « block », libre avec « none »', () => {
        expect(checkUnconsciousAction(inconscient, action('strike'))).toBe(true);
        expect(warnings).toHaveLength(1);
        settings.checkActionUsability = 'block';
        expect(checkUnconsciousAction(inconscient, action('strike'))).toBe(false);
        expect(warnings).toHaveLength(2);
        settings.checkActionUsability = 'none';
        expect(checkUnconsciousAction(inconscient, action('strike'))).toBe(true);
        expect(warnings).toHaveLength(2);
    });

    it('un personnage conscient, ou réglage des états désactivé : rien', () => {
        settings.checkActionUsability = 'block';
        expect(checkUnconsciousAction(acteur(), action('strike'))).toBe(true);
        settings.conditionsApplyToActions = false;
        expect(checkUnconsciousAction(inconscient, action('strike'))).toBe(true);
        expect(warnings).toEqual([]);
    });
});
