import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { installDir, installFile } from '../e2e/cache';

let root: string;
beforeEach(() => {
    root = mkdtempSync(path.join(tmpdir(), 'cae-cache-'));
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

/** Remplit le dossier temporaire en deux temps, pour que deux installations se chevauchent. */
const fill = (content: string) => async (partial: string) => {
    writeFileSync(path.join(partial, 'module.zip'), content);
    await setTimeout(20);
    mkdirSync(path.join(partial, 'dist'));
    writeFileSync(path.join(partial, 'dist', 'module.json'), readFileSync(path.join(partial, 'module.zip')));
};
const MARKER = 'dist/module.json';
const read = (folder: string) => readFileSync(path.join(folder, MARKER), 'utf8');

describe('installDir', () => {
    it('installe le dossier rempli, sans reste temporaire', async () => {
        const folder = path.join(root, '.cache', 'quench');
        await installDir(folder, MARKER, fill('a'));
        expect(read(folder)).toBe('a');
        expect(readdirSync(path.dirname(folder))).toEqual(['quench']);
    });

    it('deux installations en même temps réussissent toutes les deux', async () => {
        const folder = path.join(root, 'quench');
        await Promise.all([installDir(folder, MARKER, fill('a')), installDir(folder, MARKER, fill('b'))]);
        expect(['a', 'b']).toContain(read(folder));
        expect(readdirSync(root)).toEqual(['quench']);
    });

    it('garde une destination complète arrivée entre-temps', async () => {
        const folder = path.join(root, 'quench');
        await installDir(folder, MARKER, async (partial) => {
            await installDir(folder, MARKER, fill('premier'));
            await fill('second')(partial);
        });
        expect(read(folder)).toBe('premier');
        expect(readdirSync(root)).toEqual(['quench']);
    });

    it('remplace une destination incomplète', async () => {
        const folder = path.join(root, 'quench');
        mkdirSync(folder);
        writeFileSync(path.join(folder, 'reste'), '');
        await installDir(folder, MARKER, fill('a'));
        expect(read(folder)).toBe('a');
        expect(existsSync(path.join(folder, 'reste'))).toBe(false);
    });

    it('un échec ne laisse rien', async () => {
        const folder = path.join(root, 'quench');
        await expect(
            installDir(folder, MARKER, () => {
                throw new Error('panne');
            }),
        ).rejects.toThrow('panne');
        expect(readdirSync(root)).toEqual([]);
    });
});

describe('installFile', () => {
    it('écrit le fichier, puis le remplace, sans reste temporaire', () => {
        const file = path.join(root, '.cache', 'systeme.zip');
        installFile(file, Buffer.from('a'));
        installFile(file, Buffer.from('b'));
        expect(readFileSync(file, 'utf8')).toBe('b');
        expect(readdirSync(path.dirname(file))).toEqual(['systeme.zip']);
    });
});
