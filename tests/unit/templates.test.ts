import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const FOLDER = 'src/templates/combat';
const templates = readdirSync(FOLDER)
    .map((file) => readFileSync(`${FOLDER}/${file}`, 'utf8'))
    .join('\n');
const lang = JSON.parse(readFileSync('src/lang/en.json', 'utf8')) as Record<string, Record<string, unknown>>;

describe('traductions des gabarits du tracker', () => {
    it('aucune clé du cœur retirée en V14', () => {
        for (const key of ['ToggleVis', 'ToggleDead', 'PingCombatant', 'PanToCombatant']) {
            expect(templates).not.toContain(`COMBAT.${key}`);
        }
    });

    it('chaque clé du module employée existe dans lang/en.json', () => {
        const keys = [...templates.matchAll(/["']cosmere-advanced-encounters\.([\w.]+)["']/g)].map((m) => m[1]);
        expect(keys.length).toBeGreaterThan(4);
        for (const key of keys) {
            expect(lang['cosmere-advanced-encounters'], key).toHaveProperty(key);
        }
    });
});
