import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import en from '../../src/lang/en.json';
import fr from '../../src/lang/fr.json';
import manifest from '../../src/module.json';

describe('manifeste', () => {
    it('exige le socle, avec l’adresse de son manifeste', () => {
        const [required] = manifest.relationships.requires;
        expect(required.id).toBe('cosmere-enhanced-system');
        expect(required.compatibility.minimum).toBe('1.0.0');
        expect(required.manifest).toBe('https://github.com/Duncan-Idaho/cosmere-enhanced-system/releases/latest/download/module.json');
    });
});

const keys = (value: object, path = ''): string[] =>
    Object.entries(value).flatMap(([key, child]) => (typeof child === 'object' ? keys(child, `${path}${key}.`) : [`${path}${key}`]));

describe('textes', () => {
    it('chaque clé française existe en anglais', () => {
        const english = new Set(keys(en));
        expect(keys(fr).filter((key) => !english.has(key))).toEqual([]);
    });

    it('le gabarit du combattant ne dit « se relever » qu’une fois', () => {
        expect(readFileSync('src/templates/combat/advanced-combatant.hbs', 'utf8').match(/data-action="standUp"/g)).toHaveLength(1);
    });
});
