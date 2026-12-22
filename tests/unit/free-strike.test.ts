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

    it('le groupe réservé est pris avant les actions ordinaires, même à 0 action', () => {
        const base = { name: 'base', remaining: 3 };
        const free = { name: 'libre', remaining: 1, filter: 'f' };
        expect(chooseGroup([base, free], 1, () => true)).toBe(free);
        expect(chooseGroup([{ ...base, remaining: 0 }, free], 1, () => true)).toBe(free);
    });
});
