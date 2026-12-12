// Garde-fou de la liste intégrée : rien en clair (contenu sous licence), et critères d'acceptation.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';
import { BUILTIN_MOVEMENTS } from '@module/movement/builtin-list';
import { builtinKey, MovementContext, MovementEntry, MovementRegistry, movementFor, selectVariant } from '@module/movement/engine';

const FICHIER = fileURLToPath(new URL('../../src/module/movement/builtin-list.ts', import.meta.url));
const HEX64 = /^[0-9a-f]{64}$/;
const EMPREINTE_TEXTE = /^[0-9a-f]{12,64}$/;
const CHAMPS = ['distance', 'mode', 'ask', 'texts'];
const MODES = ['walk', 'fly', 'swim'];

const variantes = Object.entries(BUILTIN_MOVEMENTS).flatMap(([cle, e]) => (Array.isArray(e) ? e : [e]).map((v) => [cle, v] as const));

function contexte(id: string, description = ''): MovementContext {
    return {
        actor: { system: { movement: { walk: { rate: { value: 25 } }, fly: { rate: { value: 40 } }, swim: { rate: { value: 10 } } } } },
        item: { system: { id, description: { value: description } } },
        combatant: { token: { movementAction: 'walk' }, getFlag: vi.fn(), setFlag: vi.fn() },
        options: {},
    };
}

describe('liste intégrée : rien en clair', () => {
    it('contient des entrées', () => {
        expect(Object.keys(BUILTIN_MOVEMENTS).length).toBeGreaterThan(1);
    });

    it('chaque clé est une empreinte SHA-256 hexadécimale', () => {
        for (const cle of Object.keys(BUILTIN_MOVEMENTS)) expect(cle).toMatch(HEX64);
    });

    it('chaque entrée ne porte que des champs de données, sans regexp ni fonction', () => {
        for (const [cle, v] of variantes) {
            for (const champ of Object.keys(v)) expect(CHAMPS, `${cle}.${champ}`).toContain(champ);
            expect(v.distance === undefined || 'feet' in v.distance || 'rate' in v.distance, cle).toBe(true);
            if (v.mode !== undefined) expect(MODES).toContain(v.mode);
            for (const t of v.texts ?? []) expect(t).toMatch(EMPREINTE_TEXTE);
        }
    });

    it('le fichier ne contient aucune chaîne autre que des empreintes ou des modes', () => {
        // Après l'en-tête (commentaires vérifiés à part)
        const lignes = readFileSync(FICHIER, 'utf8').split('\n');
        const source = lignes.slice(lignes.findIndex((l) => !l.startsWith('//'))).join('\n');
        const chaines = [...source.matchAll(/(['"`])((?:\\.|(?!\1).)*)\1/g)].map((m) => m[2]);
        const imports = new Set(['./engine']);
        for (const s of chaines) {
            if (imports.has(s)) continue;
            expect(HEX64.test(s) || EMPREINTE_TEXTE.test(s) || MODES.includes(s), s).toBe(true);
        }
        // Clés nues (sans guillemets) : empreintes seulement
        const cles = [...source.matchAll(/^\s*([A-Za-z0-9_$]+)\s*:/gm)].map((m) => m[1]);
        for (const c of cles) expect(HEX64.test(c) || CHAMPS.includes(c) || ['feet', 'rate'].includes(c), c).toBe(true);
    });

    it('les commentaires ne sont que l’en-tête du fichier', () => {
        const lignes = readFileSync(FICHIER, 'utf8').split('\n');
        const debut = lignes.findIndex((l) => !l.startsWith('//'));
        expect(lignes.slice(debut).some((l) => l.includes('//') || l.includes('/*'))).toBe(false);
    });
});

describe('liste intégrée : en jeu', () => {
    const registre = new MovementRegistry(BUILTIN_MOVEMENTS);

    it('le déplacement de base ouvre la vitesse du mode', async () => {
        expect(await movementFor(registre, contexte('move'))).toEqual({ mode: 'walk', feet: 25 });
        const vol = contexte('move');
        vol.combatant.token.movementAction = 'fly';
        expect(await movementFor(registre, vol)).toEqual({ mode: 'fly', feet: 40 });
    });

    it('un déplacement limité au sol ouvre la marche, même jeton en vol', async () => {
        const entree = BUILTIN_MOVEMENTS['cce8367f5ea7376b9df9c07e56e8ad6dbcdfa0e6653fc9822812356018cf9616'];
        const vol = contexte('au-sol');
        vol.combatant.token.movementAction = 'fly';
        expect(await movementFor(new MovementRegistry({ [builtinKey('au-sol')]: entree }), vol)).toEqual({ mode: 'walk', feet: 25 });
    });

    it('une action de surge ajoutée à tort par l’ancien code n’ouvre plus rien', async () => {
        // Empreinte de son identifiant (relevé, « faux positif ») : absente de la liste.
        expect(BUILTIN_MOVEMENTS['13b324eb76e870e020db71ac1d6ea5c9b510db355c4e8652bac83745a2859365']).toBeUndefined();
    });

    it('un texte inconnu sur un identifiant à variantes donne une entrée valide', () => {
        for (const entries of Object.values(BUILTIN_MOVEMENTS)) {
            if (!Array.isArray(entries)) continue;
            const v: MovementEntry = selectVariant(entries, 'texte inconnu');
            expect(v).toBe(entries[0]);
        }
    });
});
