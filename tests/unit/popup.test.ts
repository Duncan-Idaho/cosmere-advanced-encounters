import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MovementContext, MovementQuestion, MovementRegistry, startMovement } from '@module/movement/engine';
import { popupAsker } from '@module/movement/popup';

const SCOPE = 'cosmere-advanced-encounters';

/** Ce que le joueur fait dans la popup. */
type Geste = { valider: string | 'prerempli' } | 'aucun' | 'fermer';

let config: any;
let geste: Geste;
const wait = vi.fn(async (c: any) => {
    config = c;
    if (geste === 'fermer') return null;
    const bouton = c.buttons.find((b: any) => b.action === (geste === 'aucun' ? 'none' : 'add'));
    const saisie = geste !== 'aucun' && geste.valider !== 'prerempli' ? geste.valider : champ().value;
    const resultat = await bouton.callback?.({}, { form: { elements: { squares: { value: saisie } } } }, {});
    return resultat ?? bouton.action;
});

function champ() {
    const balise = /<input[^>]*name="squares"[^>]*>/.exec(config.content)?.[0] ?? '';
    return { balise, value: /value="([^"]*)"/.exec(balise)?.[1] ?? '' };
}

function question(feet: number | null, grid = 5): MovementQuestion {
    const ctx: MovementContext = {
        actor: { name: 'acteur' },
        item: { name: 'action' },
        combatant: { token: { parent: { grid: { distance: grid } } } },
        options: {},
    };
    return { ctx, entry: { ask: true }, mode: 'walk', feet };
}

beforeEach(() => {
    wait.mockClear();
    vi.stubGlobal('foundry', { applications: { api: { DialogV2: { wait } } } });
    vi.stubGlobal('game', { i18n: { localize: (k: string) => k, format: (k: string) => k } });
});
afterEach(() => vi.unstubAllGlobals());

describe('popup du montant variable', () => {
    it('prérempli en cases par la distance calculée', async () => {
        geste = { valider: 'prerempli' };
        expect(await popupAsker(question(25))).toBe(25);
        expect(champ().value).toBe('5');
    });

    it('champ vide quand la distance est inconnue ; valider vide = aucun', async () => {
        geste = { valider: 'prerempli' };
        expect(await popupAsker(question(null))).toBeNull();
        expect(champ().value).toBe('');
    });

    it('montant modifié, converti selon la grille de la scène', async () => {
        geste = { valider: '3' };
        expect(await popupAsker(question(25, 10))).toBe(30);
    });

    it('saisie invalide ou négative = aucun', async () => {
        geste = { valider: '-2' };
        expect(await popupAsker(question(25))).toBeNull();
        geste = { valider: 'abc' };
        expect(await popupAsker(question(25))).toBeNull();
    });

    it('bouton « aucun »', async () => {
        geste = 'aucun';
        expect(await popupAsker(question(25))).toBeNull();
    });

    it('fermer = aucun, sans erreur', async () => {
        geste = 'fermer';
        expect(await popupAsker(question(25))).toBeNull();
        expect(config.rejectClose).toBe(false);
        expect(config.modal).toBeFalsy();
    });
});

describe('la popup ne retarde pas le décompte', () => {
    function contexte() {
        let flag: Record<string, number> = { walk: 0, swim: 0, fly: 0, blink: 0 };
        const combatant = {
            token: { movementAction: 'walk' },
            getFlag: () => flag,
            setFlag: vi.fn(async (_s: string, _k: string, v: Record<string, number>) => {
                flag = v;
            }),
        };
        const ctx: MovementContext = { actor: {}, item: { system: { id: 'a' } }, combatant, options: {} };
        return { ctx, combatant, flag: () => flag };
    }

    it('demande : signalée, le budget ne bouge qu\'à la réponse, sur le drapeau relu', async () => {
        const registre = new MovementRegistry();
        registre.register('a', { distance: { feet: 10 }, ask: true });
        const { ctx, combatant, flag } = contexte();
        let repondre!: (feet: number | null) => void;
        const demande = startMovement(registre, ctx, SCOPE, () => new Promise((r) => (repondre = r)));
        expect(demande.asked).toBe(true);
        expect(combatant.setFlag).not.toHaveBeenCalled();
        await combatant.setFlag(SCOPE, 'x', { walk: 5, swim: 0, fly: 0, blink: 0 });
        repondre(15);
        await demande.done;
        expect(flag().walk).toBe(20);
    });

    it('montant connu : pas de demande', async () => {
        const registre = new MovementRegistry();
        registre.register('a', { distance: { feet: 10 } });
        const { ctx, flag } = contexte();
        const asker = vi.fn(() => 0);
        const demande = startMovement(registre, ctx, SCOPE, asker);
        expect(demande.asked).toBe(false);
        await demande.done;
        expect(asker).not.toHaveBeenCalled();
        expect(flag().walk).toBe(10);
    });

    it('action inconnue : rien', async () => {
        const { ctx, combatant } = contexte();
        const demande = startMovement(new MovementRegistry(), ctx, SCOPE, () => 5);
        expect(demande.asked).toBe(false);
        expect(await demande.done).toBeUndefined();
        expect(combatant.setFlag).not.toHaveBeenCalled();
    });
});
