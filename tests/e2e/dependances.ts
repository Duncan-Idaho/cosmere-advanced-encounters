// Modules du banc que le service ne sert pas (Quench, Cosmere Advanced Cards, la version d'avant le socle) :
// téléchargés une fois dans .cache/, somme SHA256 vérifiée, puis liés dans l'instance. Le socle, lui, est servi par
// l'instance à sa dernière release : le banc le nomme sans le lier.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { installDir } from './cache';

const TAR = path.join(process.env.SystemRoot!, 'System32', 'tar.exe');
// Cosmere Advanced Cards, pour l'essai avec les deux modules (`playwright.cards.config.ts`) : sa carte « retirer Unconscious ».
/** Dernière version de Cosmere Advanced Cards faite pour le socle (pré-version de sa 1.0) ; le tag n'a pas toujours le préfixe « v » (0.4.0 : v0.4.0, 0.5.x : 0.5.x). */
const CARDS = { version: '0.9.1', tag: 'v0.9.1', sha256: '7be15d9fa88008d49b6d7ab72c493b12f45fcb216e483362eb66cebca6f0b0e8' };
const QUENCH = { version: '0.10.0', sha256: 'd0403332fe9d28e666b2b82c280ad070c71b41cb85744c0ab879857c28d32866' };

function extract(zip: Buffer, folder: string): void {
    writeFileSync(path.join(folder, 'module.zip'), zip);
    execFileSync(TAR, ['-xf', path.join(folder, 'module.zip'), '-C', folder]);
}

/** La dernière version stable d'avant le socle, jouée côte à côte (`playwright.baseline.config.ts`). */
const BASELINE = { version: '1.3.1.20', sha256: 'd0b6200caddb6058bab889032f04e294a322b685e8070b68f8a4f3a14eaadd79' };

interface Release {
    name: string;
    folder: string;
    url: string;
    sha256: string;
    /** Dossier du module dans l'archive. */
    inside?: string;
}

/** Télécharge une release (une fois, somme vérifiée) et rend le dossier du module. */
async function fetchRelease({ name, folder: id, url, sha256: expected, inside = '' }: Release): Promise<string> {
    const folder = path.resolve('.cache', id);
    const moduleDir = path.join(folder, inside);
    if (existsSync(path.join(moduleDir, 'module.json'))) return moduleDir;

    const response = await fetch(url);
    if (!response.ok) throw new Error(`${name} : ${url} répond ${response.status}`);
    const zip = Buffer.from(await response.arrayBuffer());
    const sha256 = createHash('sha256').update(zip).digest('hex');
    if (sha256 !== expected) throw new Error(`${name} : somme SHA256 inattendue (${sha256})`);

    await installDir(folder, path.join(inside, 'module.json'), (partial) => {
        extract(zip, partial);
        rmSync(path.join(partial, 'module.zip'));
    });
    return moduleDir;
}

const RELEASES = 'https://github.com/Duncan-Idaho';

export const fetchQuench = () =>
    fetchRelease({
        name: 'Quench',
        folder: `quench-${QUENCH.version}`,
        url: `https://github.com/Ethaks/FVTT-Quench/releases/download/v${QUENCH.version}/module.zip`,
        sha256: QUENCH.sha256,
        inside: 'dist',
    });

export const fetchCards = () =>
    fetchRelease({
        name: 'Cosmere Advanced Cards',
        folder: `cards-${CARDS.version}`,
        url: `${RELEASES}/cosmere-advanced-cards/releases/download/${CARDS.tag}/module.zip`,
        sha256: CARDS.sha256,
    });

export const fetchBaseline = () =>
    fetchRelease({
        name: 'Cosmere Advanced Encounters',
        folder: `encounters-${BASELINE.version}`,
        url: `${RELEASES}/cosmere-advanced-encounters/releases/download/release-${BASELINE.version}/cosmere-advanced-encounters-release-${BASELINE.version}.zip`,
        sha256: BASELINE.sha256,
    });
