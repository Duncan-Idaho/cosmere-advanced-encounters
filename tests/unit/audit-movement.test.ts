// Fonctions pures de l'audit des déplacements, sur des actions fictives (aucun contenu sous licence).
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { builtinKey, textFingerprint } from '@module/movement/engine';
import {
    audit,
    extractActions,
    fingerprint,
    isCandidate,
    keyFor,
    proposeVerdict,
    renderReport,
    renderSummary,
} from '../../scripts/movement-audit-core.mjs';

const action = (id: string, description: string, extra: Record<string, unknown> = {}) => ({
    id,
    name: `Nom ${id}`,
    type: 'action',
    pack: 'faux.pack',
    owner: null,
    description,
    ...extra,
});
const doc = (id: string, type: string, cost: string | null, description = '', system: Record<string, unknown> = {}) => ({
    name: `Nom ${id}`,
    type,
    system: { id, description: { value: description }, activation: cost ? { cost: { type: cost } } : {}, ...system },
});
const court = (html: string) => fingerprint(html).slice(0, 12);
const statuts = (r: ReturnType<typeof audit>) => r.findings.map((f) => `${f.status}:${f.id ?? f.key}`).sort();

describe('empreintes', () => {
    it('sont celles du module en jeu', () => {
        expect(keyFor('faux-bond')).toBe(builtinKey('faux-bond'));
        const html = '<p>Move  <strong>5 feet</strong>.</p>\n';
        expect(fingerprint(html)).toBe(textFingerprint(html));
        expect(fingerprint(undefined)).toBe(textFingerprint(undefined));
    });
});

describe('candidats', () => {
    it('reconnaît le mouvement et les distances, au sens large', () => {
        for (const t of ['You move.', 'You can fly.', 'a target within 30 ft', 'a 5-foot step', 'ten feet away', 'your movement rate']) {
            expect(isCandidate(`<p>${t}</p>`), t).toBe(true);
        }
        expect(isCandidate('<p>You gain 2 focus.</p>')).toBe(false);
    });

    it('ignore les chemins des liens enrichis', () => {
        expect(isCandidate('<p>See @UUID[Compendium.faux.jump.Item.fly]{this talent}.</p>')).toBe(false);
    });
});

describe('lecture des documents', () => {
    it('garde les actions activables, à tout niveau d’imbrication, et le coup des armes', () => {
        const documents = [
            { pack: 'p.a', value: doc('fausse-action', 'action', 'act', 'x') },
            { pack: 'p.a', value: doc('faux-passif', 'action', null, 'x') },
            { pack: 'p.a', value: doc('faux-talent', 'talent', 'act', 'x') },
            {
                pack: 'p.b',
                value: doc('faux-pouvoir', 'power', null, '', {
                    __embedded: { items: [doc('faux-imbrique', 'action', 'fre', 'y')] },
                }),
            },
            { pack: 'p.c', owner: 'Faux ennemi', value: doc('faux-reaction', 'action', 'rea', 'z') },
            { pack: 'p.d', value: doc('fausse-lame', 'weapon', null, 'w') },
        ];
        const lues = extractActions(documents);
        expect(lues.map((a) => a.id).sort()).toEqual(['fausse-action', 'faux-imbrique', 'faux-reaction', 'strike-fausse-lame']);
        expect(lues.find((a) => a.id === 'faux-imbrique')?.owner).toBe('Nom faux-pouvoir');
        expect(lues.find((a) => a.id === 'faux-reaction')?.owner).toBe('Faux ennemi');
        expect(lues.find((a) => a.id === 'strike-fausse-lame')?.description).toBe('w');
    });
});

describe('comparaison', () => {
    const deplace = '<p>You move 10 feet.</p>';
    const rien = '<p>An ally can move.</p>';
    const builtin = { [keyFor('a-bond')]: { distance: { feet: 10 }, texts: [court(deplace)] } };
    const reviewed = { [keyFor('b-allie')]: [court(rien)] };

    it('ne signale rien quand tout est relu', () => {
        const r = audit([action('a-bond', deplace), action('b-allie', rien), action('c-calme', '<p>Focus.</p>')], builtin, reviewed);
        expect(r.findings).toEqual([]);
        expect(r.stats).toMatchObject({ actions: 3, candidates: 2, listed: 1, reviewed: 1 });
    });

    it('signale une candidate nouvelle', () => {
        const r = audit([action('a-bond', deplace), action('b-allie', rien), action('d-neuf', deplace)], builtin, reviewed);
        expect(statuts(r)).toEqual(['new:d-neuf']);
    });

    it('signale un texte modifié, même s’il ne parle plus de mouvement', () => {
        const r = audit([action('a-bond', '<p>Autre.</p>'), action('b-allie', '<p>An ally can fly.</p>')], builtin, reviewed);
        expect(statuts(r)).toEqual(['modified:a-bond', 'modified:b-allie']);
    });

    it('accepte un texte relu sans déplacement pour un identifiant de la liste', () => {
        const partage = { ...reviewed, [keyFor('a-bond')]: [court(rien)] };
        const r = audit([action('a-bond', deplace), action('a-bond', rien), action('b-allie', rien)], builtin, partage);
        expect(r.findings).toEqual([]);
    });

    it('regroupe les copies de même identifiant et même texte', () => {
        const r = audit([action('d-neuf', deplace), action('d-neuf', deplace, { pack: 'autre' })], {}, {});
        expect(r.findings).toHaveLength(1);
        expect(r.findings[0].actions).toHaveLength(2);
    });

    it('signale les disparues, de la liste comme des relues', () => {
        const r = audit([action('c-calme', '<p>Focus.</p>')], builtin, reviewed);
        expect(r.findings.map((f) => [f.status, f.key, f.source]).sort()).toEqual(
            [
                ['disappeared', keyFor('a-bond'), 'liste'],
                ['disappeared', keyFor('b-allie'), 'relues'],
            ].sort(),
        );
    });

    it('signale une regexp de la liste qui ne trouve plus rien', () => {
        const avecRegex = { [keyFor('a-bond')]: { distance: { regex: /(?<feet>\d+) meters/ }, texts: [court(deplace)] } };
        const r = audit([action('a-bond', deplace)], avecRegex, {});
        expect(statuts(r)).toEqual(['regex:a-bond']);
    });
});

describe('verdict proposé', () => {
    it.each([
        ['You can move up to your movement rate.', 'distance { rate: 1 }'],
        ['Move up to half your movement rate.', 'distance { rate: 0.5 }'],
        ['You can leap up to 40 feet.', 'distance { feet: 40 }'],
        ['You can fly up to 20 feet.', "distance { feet: 20 }, mode 'fly'"],
        ['You move up to 10 feet if you hit.', 'distance { feet: 10 }, ask'],
        ['An ally can move 10 feet.', 'sans déplacement'],
    ])('%s → %s', (texte, attendu) => {
        expect(proposeVerdict(`<p>${texte}</p>`)).toBe(attendu);
    });
});

describe('sorties', () => {
    const r = audit([action('d-neuf', '<p>You can move up to 10 feet. Gain focus.</p>')], {}, {});

    it('le rapport hors dépôt nomme l’action, cite la phrase et donne les empreintes', () => {
        const rapport = renderReport(r, [{ id: 'faux', version: '1.0.0' }]);
        expect(rapport).toContain('Nom d-neuf');
        expect(rapport).toContain('You can move up to 10 feet.');
        expect(rapport).toContain(keyFor('d-neuf'));
        expect(rapport).toContain('faux 1.0.0');
    });

    it('le résumé ne porte ni nom, ni identifiant, ni texte', () => {
        const resume = renderSummary(r);
        expect(resume).not.toMatch(/d-neuf|focus|10 feet/);
        expect(resume).toContain(keyFor('d-neuf'));
    });
});

describe('fichier des actions relues sans déplacement', () => {
    const fichier = fileURLToPath(new URL('../../scripts/movement-reviewed.json', import.meta.url));

    it('ne contient que des empreintes', () => {
        const relues = JSON.parse(readFileSync(fichier, 'utf8')) as Record<string, string[]>;
        for (const [cle, textes] of Object.entries(relues)) {
            expect(cle).toMatch(/^[0-9a-f]{64}$/);
            expect(textes.length).toBeGreaterThan(0);
            for (const t of textes) expect(t).toMatch(/^[0-9a-f]{12}$/);
        }
    });
});
