import { beforeEach, describe, expect, it } from 'vitest';
import { asRecordModes, limitedVision, restoredVision, sensesLimit, snapshot } from '@module/disoriented-vision';

beforeEach(() => {
    const g = globalThis as any;
    g.game = { settings: { get: () => true } };
    g.foundry = {
        utils: { deepClone: (v: any) => JSON.parse(JSON.stringify(v)) },
        data: { operators: { ForcedReplacement: { create: (value: any) => ({ remplace: value }) } } },
    };
});

const acteur = (range: number, { status = true, affected = true }: { status?: boolean; affected?: boolean } = {}) => ({
    statuses: new Set(status ? ['disoriented'] : []),
    system: { senses: { range: { value: range }, obscuredAffected: affected } },
});

describe('rayon des sens', () => {
    it('le rayon du système sous Disoriented', () => expect(sensesLimit(acteur(10))).toBe(10));
    it('sans l’état : rien', () => expect(sensesLimit(acteur(10, { status: false }))).toBeNull());
    it('réglage coupé : rien', () => expect(sensesLimit(acteur(10), false)).toBeNull());
    it('sens non affectés : rien', () => expect(sensesLimit(acteur(10, { affected: false }))).toBeNull());
    it('Awareness 9+ (valeur maximale du système) : rien', () =>
        expect(sensesLimit(acteur(Number.MAX_SAFE_INTEGER))).toBeNull());
});

describe('vision limitée', () => {
    const source = { sight: { enabled: false, range: null }, detectionModes: [{ id: 'seeInvisibility', enabled: true, range: 60 }] };

    it('borne tous les modes et ajoute la perception de la lumière', () => {
        const update = limitedVision(snapshot(source), 10);
        expect(update['sight.enabled']).toBe(true);
        expect(update['sight.range']).toBe(10);
        expect(update.detectionModes).toEqual([
            { id: 'seeInvisibility', enabled: true, range: 10 },
            { id: 'lightPerception', enabled: true, range: 10 },
        ]);
    });

    it('borne la portée choisie à la main, même quand le système règle la vue', () => {
        const far = snapshot({ sight: { enabled: true, range: null } }, 10);
        expect(limitedVision(far, 10)['sight.range']).toBe(10);
        expect(restoredVision(far, 10)['sight.range']).toBeNull();
    });

    it('une portée réglée par le système suit le rayon des sens, aussi au retour', () => {
        const original = snapshot({ sight: { enabled: true, range: 10 } }, 10);
        expect(limitedVision(original, 20)['sight.range']).toBe(20);
        expect(restoredVision(original, 20)['sight.range']).toBe(20);
        expect(restoredVision(original, null)['sight.range']).toBeNull();
    });

    it('ne rallonge jamais une portée plus courte', () => {
        const update = limitedVision(snapshot({ detectionModes: [{ id: 'x', range: 5 }], sight: { range: 5 } }), 20);
        expect(update['sight.range']).toBe(5);
        expect(update.detectionModes[0].range).toBe(5);
    });

    it('la remise rend les valeurs d’origine exactement', () => {
        expect(restoredVision(snapshot(source))).toEqual({
            'sight.enabled': false,
            'sight.range': null,
            detectionModes: source.detectionModes,
        });
    });
});

// Foundry 14 : les modes de détection du jeton sont un objet indexé par identifiant (portée illimitée : null).
describe('vision limitée, modes de détection de Foundry 14', () => {
    const source = { sight: { enabled: false, range: null }, detectionModes: { seeInvisibility: { enabled: true, range: null } } };

    it('borne tous les modes et ajoute la perception de la lumière', () => {
        expect(limitedVision(snapshot(source), 10).detectionModes).toEqual({
            seeInvisibility: { enabled: true, range: 10 },
            lightPerception: { enabled: true, range: 10 },
        });
    });

    it('ne rallonge jamais une portée plus courte', () => {
        const short = snapshot({ detectionModes: { lightPerception: { enabled: false, range: 5 } } });
        expect(limitedVision(short, 20).detectionModes).toEqual({ lightPerception: { enabled: false, range: 5 } });
    });

    it('la remise remplace les modes : le mode ajouté ne reste pas', () => {
        expect(restoredVision(snapshot(source)).detectionModes).toEqual({ remplace: source.detectionModes });
    });

    it('valeurs d’origine gardées en liste (monde passé de Foundry 13 à 14) : lues comme un objet', () => {
        const kept = snapshot({ detectionModes: [{ id: 'seeInvisibility', enabled: true, range: 60 }] });
        expect(limitedVision(asRecordModes(kept), 10).detectionModes).toEqual({
            seeInvisibility: { enabled: true, range: 10 },
            lightPerception: { enabled: true, range: 10 },
        });
    });
});
