// Modules du banc qui ne viennent pas du service (Quench, Cosmere Enhanced System) :
// téléchargés une fois dans .cache/, somme SHA256 vérifiée, puis liés dans l'instance.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { installDir } from './cache';

const TAR = path.join(process.env.SystemRoot!, 'System32', 'tar.exe');
const QUENCH = { version: '0.10.0', sha256: 'd0403332fe9d28e666b2b82c280ad070c71b41cb85744c0ab879857c28d32866' };

function extract(zip: Buffer, folder: string): void {
    writeFileSync(path.join(folder, 'module.zip'), zip);
    execFileSync(TAR, ['-xf', path.join(folder, 'module.zip'), '-C', folder]);
}

/** Le socle, à la version minimale exigée par le manifeste ou plus récente. */
const ENHANCED_SYSTEM = { version: '1.0.0', sha256: '5ce6d1543844644c939e28d3ccead4b75b3ecc9d96856c9fcb30312e37fadd08' };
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

/**
 * Une copie du socle pour ce seul banc : Foundry écrit dans son compendium (la 14 le convertit, et la 13 n'y lit plus les
 * effets), et deux bancs ne peuvent pas l'ouvrir en même temps. À supprimer par `remove` à la fin.
 */
export async function enhancedSystemCopy(): Promise<{ folder: string; remove(): void }> {
    mkdirSync('.cache', { recursive: true });
    const folder = mkdtempSync(path.resolve('.cache', 'socle-'));
    cpSync(await fetchEnhancedSystem(), folder, { recursive: true });
    return { folder, remove: () => rmSync(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) };
}

const fetchEnhancedSystem = () =>
    fetchRelease({
        name: 'Cosmere Enhanced System',
        folder: `enhanced-system-${ENHANCED_SYSTEM.version}`,
        url: `${RELEASES}/cosmere-enhanced-system/releases/download/v${ENHANCED_SYSTEM.version}/module.zip`,
        sha256: ENHANCED_SYSTEM.sha256,
    });

export const fetchBaseline = () =>
    fetchRelease({
        name: 'Cosmere Advanced Encounters',
        folder: `encounters-${BASELINE.version}`,
        url: `${RELEASES}/cosmere-advanced-encounters/releases/download/release-${BASELINE.version}/cosmere-advanced-encounters-release-${BASELINE.version}.zip`,
        sha256: BASELINE.sha256,
    });
