import { describe, expect, it } from 'vitest';
import { chooseGroup } from '@module/action-rules/engine';
import { grantsFreeStrike, isFreeStrike } from '@module/action-rules/free-strike';

const action = (id: string, extra: Record<string, unknown> = {}) => ({ system: { id }, ...extra }) as any;
const weaponStrike = (attack: string) =>
    action('strike-essai', { isStrikeAction: true, parent: { system: { attack: { type: attack } } } });

describe("réaction qui paie la frappe suivante", () => {
    it("les deux écritures de l'identifiant (système, manuels)", () => {
        expect(grantsFreeStrike(action(['reactive', 'strike'].join('_')))).toBe(true);
        expect(grantsFreeStrike(action(['reactive', 'strike'].join('-')))).toBe(true);
    });

    it("une autre action, ou un objet sans identifiant : non", () => {
        expect(grantsFreeStrike(action('essai'))).toBe(false);
        expect(grantsFreeStrike({ system: {} } as any)).toBe(false);
    });
});

describe('frappe payée par la réaction', () => {
    it("frappe d'arme de mêlée, frappe d'adversaire, à mains nues, action de frappe générique", () => {
        expect(isFreeStrike(weaponStrike('melee'))).toBe(true);
        expect(isFreeStrike(action('strike-essai'))).toBe(true);
        expect(isFreeStrike(action(['unarmed', 'attack'].join('-')))).toBe(true);
        expect(isFreeStrike(action(['unarmed', 'attack'].join('_')))).toBe(true);
        expect(isFreeStrike(action('strike'))).toBe(true);
        expect(isFreeStrike(action('unarmed'))).toBe(true);
    });

    it('frappe à distance, autre action, objet sans identifiant : non', () => {
        expect(isFreeStrike(weaponStrike('ranged'))).toBe(false);
        expect(isFreeStrike(action('essai'))).toBe(false);
        expect(isFreeStrike(action('reload-essai'))).toBe(false);
        expect(isFreeStrike({ system: {} } as any)).toBe(false);
    });

    // Descriptions inventées, à la forme des blocs de statistiques : « Attack +N; Reach … » ou « Range … ».
    const adversary = (id: string, header: string) =>
        action(id, {
            actor: { type: 'adversary' },
            system: { id, description: { value: `<p><strong>Attack</strong> +1; ${header};&nbsp;Targets one; essai</p>` } },
        });

    it("adversaire : la frappe à distance n'est pas couverte, la frappe qui a aussi une allonge l'est", () => {
        expect(isFreeStrike(adversary('strike-essai', 'Range 80/320 ft.'))).toBe(false);
        expect(isFreeStrike(adversary('strike-essai', 'Reach 5 ft.'))).toBe(true);
        expect(isFreeStrike(adversary('strike-essai', 'Reach 5 ft. or Range 20/60 ft.'))).toBe(true);
    });

    it("adversaire : une attaque à allonge sans préfixe « strike- » est couverte, pas à distance ni hors attaque", () => {
        expect(isFreeStrike(adversary('essai', 'Reach 10 ft.'))).toBe(true);
        expect(isFreeStrike(adversary('essai', 'Range 30 ft.'))).toBe(false);
        const test = action('essai', {
            actor: { type: 'adversary' },
            system: { id: 'essai', description: { value: '<p>Makes a test against a target within reach.</p>' } },
        });
        expect(isFreeStrike(test)).toBe(false);
    });

    it("la description d'un personnage ne rend pas une action gratuite", () => {
        const talent = adversary('essai', 'Reach 5 ft.');
        talent.actor.type = 'character';
        expect(isFreeStrike(talent)).toBe(false);
    });

    it('le groupe réservé est pris avant les actions ordinaires, même à 0 action', () => {
        const base = { name: 'base', remaining: 3 };
        const free = { name: 'libre', remaining: 1, filter: 'f' };
        expect(chooseGroup([base, free], 1, () => true)).toBe(free);
        expect(chooseGroup([{ ...base, remaining: 0 }, free], 1, () => true)).toBe(free);
    });
});
