import { describe, expect, it } from 'vitest';
import { standUpAllowed, STAND_UP_SPEED_PENALTY } from '../../src/module/stand-up';
import { MovementRegistry, penalizedSpeed, planMovement } from '../../src/module/movement/engine';
import { movementConditions } from '../../src/module/movement/conditions';

const on = { enabled: true, started: true };

describe('bouton « se relever »', () => {
    it('montré à un combattant Prone, combat commencé, réglage activé', () => {
        expect(standUpAllowed(new Set(['prone']), on)).toBe(true);
        expect(standUpAllowed(new Set(['prone', 'slowed']), on)).toBe(true);
    });

    it('caché sans Prone, hors combat ou réglage désactivé', () => {
        expect(standUpAllowed(new Set(['slowed']), on)).toBe(false);
        expect(standUpAllowed(undefined, on)).toBe(false);
        expect(standUpAllowed(new Set(['prone']), { ...on, enabled: false })).toBe(false);
        expect(standUpAllowed(new Set(['prone']), { ...on, started: false })).toBe(false);
    });

    it.each(['restrained', 'immobilized', 'unconscious'])('caché quand %s interdit de se déplacer', (status) => {
        expect(standUpAllowed(new Set(['prone', status]), on)).toBe(false);
    });
});

describe('vitesse réduite après s’être relevé', () => {
    const registry = new MovementRegistry();
    registry.register('plein', { distance: { rate: 1 } });
    registry.register('moitie', { distance: { rate: 0.5 } });
    registry.register('fixe', { distance: { feet: 10 } });
    registry.register('repli', { distance: { regex: /(?<feet>\d+) feet/, fallback: { rate: 1 } } });

    const feet = (id: string, speed = 25, statuses: string[] = [], penalty = STAND_UP_SPEED_PENALTY) =>
        planMovement(registry, {
            actor: { system: { movement: { walk: { rate: { value: speed } } } } },
            item: { system: { id } },
            combatant: {},
            options: {},
            conditions: () => movementConditions(new Set(statuses)),
            speedPenalty: () => penalty,
        })!.feet;

    it('retire 5 à la vitesse avant la fraction et la moitié', () => {
        expect(feet('plein')).toBe(20);
        expect(feet('moitie')).toBe(10);
        expect(feet('plein', 30, ['slowed'])).toBe(13);
        expect(feet('repli')).toBe(20);
    });

    it('ne descend pas sous 0', () => {
        expect(feet('plein', 3)).toBe(0);
        expect(penalizedSpeed(0, 5)).toBe(0);
    });

    it('ne touche pas les distances fixes, ni rien sans réduction', () => {
        expect(feet('fixe')).toBe(10);
        expect(feet('plein', 25, [], 0)).toBe(25);
    });
});
