import { describe, expect, it } from 'vitest';
import { rowClickActions, turnStartActions } from '@module/tracker-selection/rules';

describe('clic sur une ligne', () => {
    const base = { audience: 'all', isGM: false, owned: true, visible: true, pan: true } as const;

    it('jeton possédé : sélection, centrage selon le réglage', () => {
        expect(rowClickActions(base)).toEqual({ select: true, pan: true });
        expect(rowClickActions({ ...base, pan: false })).toEqual({ select: true, pan: false });
    });

    it('jeton non possédé : centrage seul, et seulement s’il est visible', () => {
        const other = { ...base, owned: false };
        expect(rowClickActions(other)).toEqual({ select: false, pan: true });
        expect(rowClickActions({ ...other, visible: false })).toEqual({ select: false, pan: false });
        expect(rowClickActions({ ...other, pan: false })).toEqual({ select: false, pan: false });
    });

    it('réglage du clic : désactivé, MJ seulement', () => {
        const none = { select: false, pan: false };
        expect(rowClickActions({ ...base, audience: 'off', isGM: true })).toEqual(none);
        expect(rowClickActions({ ...base, audience: 'gm' })).toEqual(none);
        expect(rowClickActions({ ...base, audience: 'gm', isGM: true })).toEqual({ select: true, pan: true });
    });
});

describe('début du tour', () => {
    const gm = { audience: 'gm', isGM: true, owned: true, hasPlayerOwner: false, pan: false } as const;
    const player = { ...gm, audience: 'all', isGM: false, hasPlayerOwner: true } as const;
    const none = { select: false, pan: false };

    it('MJ : les acteurs qu’aucun joueur ne possède', () => {
        expect(turnStartActions(gm)).toEqual({ select: true, pan: false });
        expect(turnStartActions({ ...gm, audience: 'all' })).toEqual({ select: true, pan: false });
        expect(turnStartActions({ ...gm, hasPlayerOwner: true })).toEqual(none);
    });

    it('joueur : ses acteurs, et seulement avec « tout le monde »', () => {
        expect(turnStartActions(player)).toEqual({ select: true, pan: false });
        expect(turnStartActions({ ...player, owned: false })).toEqual(none);
        expect(turnStartActions({ ...player, audience: 'gm' })).toEqual(none);
    });

    it('désactivé : rien ; centrage seulement avec une sélection et le réglage', () => {
        expect(turnStartActions({ ...gm, audience: 'off' })).toEqual(none);
        expect(turnStartActions({ ...gm, pan: true })).toEqual({ select: true, pan: true });
        expect(turnStartActions({ ...player, owned: false, pan: true })).toEqual(none);
    });
});
