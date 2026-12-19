import { describe, expect, it, vi } from 'vitest';
import {
    applyConditions,
    gainMovement,
    movementConditions,
    MovementShares,
    NO_CONDITIONS,
    reducedSpeed,
    spendMovement,
} from '@module/movement/conditions';
import { MovementContext, MovementDistance, movementFor, MovementRegistry, startMovement } from '@module/movement/engine';

const cond = (...statuses: string[]) => movementConditions(new Set(statuses));
const vide = () => ({ walk: 0, swim: 0, fly: 0, blink: 0 });

function contexte(statuses: string[], description = '') {
    const flags: Record<string, any> = {};
    const combatant = {
        token: { movementAction: 'walk' },
        getFlag: (_s: string, key: string) => flags[key],
        setFlag: async (_s: string, key: string, value: unknown) => {
            flags[key] = value;
        },
    };
    const etats = new Set(statuses);
    const ctx: MovementContext = {
        actor: { system: { movement: { walk: { rate: { value: 25 } } } } },
        item: { system: { id: 'a', description: { value: description } } },
        combatant,
        options: {},
        conditions: () => movementConditions(etats),
    };
    return { ctx, flags, etats };
}

function registre(distance: MovementDistance, ask?: boolean) {
    const r = new MovementRegistry();
    r.register('a', { distance, ask });
    return r;
}

// Le tableau de l'issue : montant ajouté par une action, selon l'état.
describe('montant ajouté selon les états', () => {
    const rate: MovementDistance = { rate: 1 };
    const feet: MovementDistance = { feet: 30 };
    const regex: MovementDistance = { regex: /(?<feet>\d+) feet/ };
    const repli: MovementDistance = { regex: /(?<feet>\d+) feet/, fallback: { rate: 1 } };
    const compute: MovementDistance = { compute: () => 30 };

    it.each([
        ['aucun', [], rate, 25],
        ['slowed', ['slowed'], rate, 13],
        ['prone', ['prone'], rate, 13],
        ['slowed et prone, une seule fois', ['slowed', 'prone'], rate, 13],
        ['restrained', ['restrained'], rate, undefined],
        ['immobilized', ['immobilized'], rate, undefined],
        ['unconscious', ['unconscious'], rate, undefined],
        ['slowed, distance fixe', ['slowed'], feet, 30],
        ['prone, texte', ['prone'], regex, 30],
        ['restrained, distance fixe', ['restrained'], feet, 30],
        ['restrained, texte', ['restrained'], regex, 30],
        ['restrained, compute', ['restrained'], compute, 30],
        ['immobilized, distance fixe', ['immobilized'], feet, undefined],
        ['unconscious, compute', ['unconscious'], compute, undefined],
    ] as const)('%s', async (_nom, statuses, distance, attendu) => {
        const { ctx } = contexte([...statuses], '30 feet');
        const resultat = await movementFor(registre(distance), ctx);
        expect(resultat?.feet).toBe(attendu);
    });

    it('repli calculé sur la vitesse : réduit', async () => {
        const { ctx } = contexte(['slowed'], 'rien');
        expect((await movementFor(registre(repli), ctx))?.feet).toBe(13);
    });

    it('demande : prérempli réduit, réponse gardée', async () => {
        const { ctx } = contexte(['slowed']);
        const asker = vi.fn(() => 25);
        expect((await movementFor(registre({ rate: 1 }, true), ctx, asker))?.feet).toBe(25);
        expect(asker).toHaveBeenCalledWith(expect.objectContaining({ feet: 13 }));
    });

    it.each(['immobilized', 'unconscious'])('%s : pas de demande', async (statut) => {
        const { ctx } = contexte([statut]);
        const asker = vi.fn(() => 25);
        const lance = startMovement(registre({ rate: 1 }, true), ctx, 'm', asker);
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
        await startMovement(registre({ rate: 1 }, true), ctx, 'm', asker).done;
        expect(flags.remainingMovementFromLastAction).toBeUndefined();
    });

    it('note la part calculée sur la vitesse et la part déjà réduite', async () => {
        const { ctx, flags } = contexte(['slowed']);
        await startMovement(registre({ rate: 1 }), ctx, 'm').done;
        expect(flags.remainingMovementFromLastAction.walk).toBe(13);
        expect(flags.movementShares.walk).toEqual({ speedFull: 0, speedReduced: 13, fixedReduced: 0 });
    });
});

describe('arrondi', () => {
    it.each([
        [25, 13],
        [30, 15],
        [12.5, 7],
        [0, 0],
    ])('%s → %s', (vitesse, attendu) => {
        expect(reducedSpeed(vitesse, cond('slowed'))).toBe(attendu);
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
        return applyConditions(etat.budget, etat.shares, cond(...statuses));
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

    it('de Slowed à Prone : pas de seconde division, rien rendu', () => {
        const ralenti = apres([[25, true]], ['slowed']);
        const libre = applyConditions(ralenti.budget, ralenti.shares, NO_CONDITIONS);
        expect(libre.budget.walk).toBe(13);
        expect(applyConditions(libre.budget, libre.shares, cond('prone')).budget.walk).toBe(13);
    });

    it("seule la part gagnée sans l'état est divisée à son retour", () => {
        const ralenti = apres([[25, true]], ['slowed']);
        const gagne = gainMovement(ralenti.budget, ralenti.shares, 'walk', 25, { fromSpeed: true, halved: false });
        expect(applyConditions(gagne.budget, gagne.shares, cond('slowed')).budget.walk).toBe(26);
    });

    it('la dépense prend la vitesse avant la distance fixe', () => {
        let etat = gainMovement(vide(), {}, 'walk', 25, { fromSpeed: true, halved: false });
        etat = gainMovement(etat.budget, etat.shares, 'walk', 10, { fromSpeed: false, halved: false });
        const reste = spendMovement(etat.budget, etat.shares, 'walk', 20);
        expect(reste.budget.walk).toBe(15);
        expect(applyConditions(reste.budget, reste.shares, cond('restrained')).budget.walk).toBe(10);
    });

    it('budget remis à zéro ailleurs : les anciennes parts ne comptent plus', () => {
        const ancien = apres([[25, true]], []).shares;
        const neuf = apres([[10, false]], ['restrained'], ancien);
        expect(neuf.budget.walk).toBe(10);
    });
});
