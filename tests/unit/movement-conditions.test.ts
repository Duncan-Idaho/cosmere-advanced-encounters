import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyConditions, gainMovement, MovementShares, NO_CONDITIONS, reducedSpeed, spendMovement } from '@module/movement/conditions';
import { ModeSpeed, MovementContext, MovementEntry, startMovement } from '@module/movement/engine';
import { actorMovementConditions, getSpeed } from '@module/movement/speed';
import { stubWorld, type World } from './ces';

let world: World;
beforeEach(() => {
    world = stubWorld();
});
afterEach(() => vi.unstubAllGlobals());

const RATES = { walk: 25, swim: 10, fly: 0 };
const acteur = (statuses: Iterable<string>, speeds: Record<string, number> = RATES): any => ({
    statuses,
    speeds,
    // La fiche : la règle `speed.net` du socle l'a déjà réduite ; elle ne doit pas être lue.
    system: { movement: Object.fromEntries(Object.keys(speeds).map((mode) => [mode, { rate: { value: 1 } }])) },
});
const pour = (...statuses: string[]) => (mode: any = 'walk') => actorMovementConditions(acteur(statuses), mode);
const vide = () => ({ walk: 0, swim: 0, fly: 0, blink: 0 });

function contexte(statuses: string[], walk = 25) {
    const flags: Record<string, any> = {};
    const combatant = {
        token: { movementAction: 'walk' },
        getFlag: (_s: string, key: string) => flags[key],
        setFlag: async (_s: string, key: string, value: unknown) => {
            flags[key] = value;
        },
    };
    const etats = new Set(statuses);
    const speed = (mode: any): ModeSpeed => ({ feet: walk, conditions: actorMovementConditions(acteur(etats), mode) });
    const ctx: MovementContext = { item: {}, combatant, speed };
    return { ctx, flags, etats };
}

const ajoute = async (distance: MovementEntry['distance'], ctx: MovementContext) => (await startMovement({ distance }, ctx, 'm').done)?.feet;

describe('montant ajouté selon les états', () => {
    it.each([
        ['aucun', [], { rate: 1 }, 25],
        ['slowed', ['slowed'], { rate: 1 }, 13],
        ['prone', ['prone'], { rate: 1 }, 13],
        ['slowed et prone, une seule fois', ['slowed', 'prone'], { rate: 1 }, 13],
        // 12,5 divisé par deux, un seul arrondi : 7 ; la moitié de la vitesse nette (13) donnerait 6,5
        ['slowed, demi-vitesse', ['slowed'], { rate: 0.5 }, 7],
        ['restrained', ['restrained'], { rate: 1 }, undefined],
        ['immobilized', ['immobilized'], { rate: 1 }, undefined],
        ['unconscious', ['unconscious'], { rate: 1 }, undefined],
        ['slowed, distance fixe', ['slowed'], { feet: 30 }, 30],
        ['restrained, distance fixe', ['restrained'], { feet: 30 }, 30],
        ['immobilized, distance fixe', ['immobilized'], { feet: 30 }, undefined],
    ] as const)('%s', async (_nom, statuses, distance, attendu) => {
        expect(await ajoute(distance, contexte([...statuses]).ctx)).toBe(attendu);
    });

    it('demande : prérempli réduit, réponse gardée', async () => {
        const { ctx } = contexte(['slowed']);
        const asker = vi.fn(() => 25);
        expect((await startMovement({ distance: { rate: 1 }, ask: true }, ctx, 'm', asker).done)?.feet).toBe(25);
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: 13 }));
    });

    it.each(['immobilized', 'unconscious'])('%s : pas de demande', async (statut) => {
        const asker = vi.fn(() => 25);
        const lance = startMovement({ distance: { rate: 1 }, ask: true }, contexte([statut]).ctx, 'm', asker);
        expect(lance.asked).toBe(false);
        expect(await lance.done).toBeUndefined();
        expect(asker).not.toHaveBeenCalled();
    });

    it("état arrivé pendant la demande : Immobilized n'ajoute rien", async () => {
        const { ctx, etats, flags } = contexte([]);
        const asker = vi.fn(() => {
            etats.add('immobilized');
            return 20;
        });
        await startMovement({ distance: { rate: 1 }, ask: true }, ctx, 'm', asker).done;
        expect(flags.remainingMovementFromLastAction).toBeUndefined();
    });

    it('note la part calculée sur la vitesse et la part déjà réduite', async () => {
        const { ctx, flags } = contexte(['slowed']);
        await startMovement({ distance: { rate: 1 } }, ctx, 'm').done;
        expect(flags.remainingMovementFromLastAction.walk).toBe(13);
        expect(flags.movementShares.walk).toEqual({ speedFull: 0, speedReduced: 13, fixedReduced: 0 });
    });
});

describe('lecture de la vitesse du socle', () => {
    const vitesse = (statuses: string[], mode: any = 'walk', speeds?: Record<string, number>) => getSpeed({ actor: acteur(statuses, speeds) } as never, mode);

    it('part de la vitesse d’avant les états, jamais de la fiche déjà réduite', () => {
        expect(vitesse([])).toBe(25);
        expect(vitesse(['slowed'])).toBe(13);
        expect(vitesse(['restrained'])).toBe(0);
        expect(vitesse([], 'walk', { walk: -5, swim: 0, fly: 0 })).toBe(0);
    });

    it('blink : pas de vitesse ; subit ce qui touche tous les modes', () => {
        expect(vitesse([], 'blink')).toBeNull();
        expect(pour('immobilized')('blink')).toEqual({ halved: false, noSpeed: false, immobile: true });
        expect(pour('slowed')('blink').halved).toBe(true);
        expect(pour()('blink')).toEqual(NO_CONDITIONS);
    });

    it('moitié vue même quand la vitesse est nulle (pas de vol, Restrained)', () => {
        expect(pour('slowed')('fly').halved).toBe(true);
        expect(pour('restrained', 'prone')()).toEqual({ halved: true, noSpeed: true, immobile: false });
    });

    it('réglage des états désactivé : aucun effet', () => {
        world.settings.conditionsApplyToActions = false;
        expect(pour('immobilized')()).toEqual(NO_CONDITIONS);
        expect(vitesse(['slowed'])).toBe(25);
    });
});

describe('arrondi', () => {
    it.each([
        [25, 13],
        [30, 15],
        [12.5, 7],
        [0, 0],
    ])('%s → %s', (vitesse, attendu) => {
        expect(reducedSpeed(vitesse, pour('slowed')())).toBe(attendu);
    });

    it('sans état : inchangé', () => expect(reducedSpeed(12.5, NO_CONDITIONS)).toBe(12.5));
});

// Le reste du budget quand l'état arrive en plein tour.
describe('état qui arrive en plein tour', () => {
    function apres(gains: [number, boolean][], statuses: string[], depart?: MovementShares) {
        let etat = { budget: vide(), shares: depart ?? {} };
        for (const [feet, fromSpeed] of gains) {
            etat = gainMovement(etat.budget, etat.shares, 'walk', feet, { fromSpeed, halved: false });
        }
        return applyConditions(etat.budget, etat.shares, pour(...statuses));
    }

    it.each(['slowed', 'prone'])('%s : moitié de tout, au pied supérieur', (statut) => {
        expect(apres([[25, true]], [statut]).budget.walk).toBe(13);
        expect(apres([[25, true], [10, false]], [statut]).budget.walk).toBe(18);
    });

    it('slowed et prone : une seule fois', () => {
        expect(apres([[24, true]], ['slowed', 'prone']).budget.walk).toBe(12);
    });

    it('restrained : la part de vitesse seule part', () => {
        expect(apres([[25, true], [10, false]], ['restrained']).budget.walk).toBe(10);
    });

    it.each(['immobilized', 'unconscious'])('%s : plus rien', (statut) => {
        expect(apres([[25, true], [10, false]], [statut]).budget).toEqual(vide());
    });

    it('une distance fixe en vol, sans vitesse de vol, est divisée aussi', () => {
        const vol = gainMovement(vide(), {}, 'fly', 60, { fromSpeed: false, halved: false });
        expect(applyConditions(vol.budget, vol.shares, pour('slowed')).budget.fly).toBe(30);
    });

    it('de Slowed à Prone : pas de seconde division, rien rendu', () => {
        const ralenti = apres([[25, true]], ['slowed']);
        const libre = applyConditions(ralenti.budget, ralenti.shares, pour());
        expect(libre.budget.walk).toBe(13);
        expect(applyConditions(libre.budget, libre.shares, pour('prone')).budget.walk).toBe(13);
    });

    it("seule la part gagnée sans l'état est divisée à son retour", () => {
        const ralenti = apres([[25, true]], ['slowed']);
        const gagne = gainMovement(ralenti.budget, ralenti.shares, 'walk', 25, { fromSpeed: true, halved: false });
        expect(applyConditions(gagne.budget, gagne.shares, pour('slowed')).budget.walk).toBe(26);
    });

    it('la dépense prend la vitesse avant la distance fixe', () => {
        let etat = gainMovement(vide(), {}, 'walk', 25, { fromSpeed: true, halved: false });
        etat = gainMovement(etat.budget, etat.shares, 'walk', 10, { fromSpeed: false, halved: false });
        const reste = spendMovement(etat.budget, etat.shares, 'walk', 20);
        expect(reste.budget.walk).toBe(15);
        expect(applyConditions(reste.budget, reste.shares, pour('restrained')).budget.walk).toBe(10);
    });

    it('budget remis à zéro ailleurs : les anciennes parts ne comptent plus', () => {
        const ancien = apres([[25, true]], []).shares;
        expect(apres([[10, false]], ['restrained'], ancien).budget.walk).toBe(10);
    });
});
