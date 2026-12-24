// Modules du banc qui ne viennent pas du service (Quench, Cosmere Advanced Cards) :
// téléchargés une fois dans .cache/, somme SHA256 vérifiée, puis liés dans l'instance.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { installDir } from './cache';

const TAR = path.join(process.env.SystemRoot!, 'System32', 'tar.exe');
// Cosmere Advanced Cards, pour l'essai avec les deux modules (`playwright.cards.config.ts`) : sa carte « retirer Unconscious ».
/** Dernière release de Cosmere Advanced Cards ; le tag n'a pas toujours le préfixe « v » (0.4.0 : v0.4.0, 0.5.x : 0.5.x). */
const CARDS = { version: '0.5.1', tag: '0.5.1', sha256: '12fbaa16709ac8f3ff6471ca9db40db40c42b495a315f7e46b1d8e143c70db12' };
const QUENCH = { version: '0.10.0', sha256: 'd0403332fe9d28e666b2b82c280ad070c71b41cb85744c0ab879857c28d32866' };

function extract(zip: Buffer, folder: string): void {
    writeFileSync(path.join(folder, 'module.zip'), zip);
    execFileSync(TAR, ['-xf', path.join(folder, 'module.zip'), '-C', folder]);
}

/** Télécharge Quench (une fois, somme vérifiée) et rend le dossier du module. */
export async function fetchQuench(): Promise<string> {
    const folder = path.resolve('.cache', `quench-${QUENCH.version}`);
    const moduleDir = path.join(folder, 'dist');
    if (existsSync(path.join(moduleDir, 'module.json'))) return moduleDir;

    const url = `https://github.com/Ethaks/FVTT-Quench/releases/download/v${QUENCH.version}/module.zip`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Quench : ${url} répond ${response.status}`);
    const zip = Buffer.from(await response.arrayBuffer());
    const sha256 = createHash('sha256').update(zip).digest('hex');
    if (sha256 !== QUENCH.sha256) throw new Error(`Quench : somme SHA256 inattendue (${sha256})`);

    await installDir(folder, 'dist/module.json', (partial) => extract(zip, partial));
    return moduleDir;
}

/** Télécharge Cosmere Advanced Cards (une fois, somme vérifiée) et rend le dossier du module. */
export async function fetchCards(): Promise<string> {
    const folder = path.resolve('.cache', `cards-${CARDS.version}`);
    if (existsSync(path.join(folder, 'module.json'))) return folder;

    const url = `https://github.com/Duncan-Idaho/cosmere-advanced-cards/releases/download/${CARDS.tag}/module.zip`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Cosmere Advanced Cards : ${url} répond ${response.status}`);
    const zip = Buffer.from(await response.arrayBuffer());
    const sha256 = createHash('sha256').update(zip).digest('hex');
    if (sha256 !== CARDS.sha256) throw new Error(`Cosmere Advanced Cards : somme SHA256 inattendue (${sha256})`);

    await installDir(folder, 'module.json', (partial) => {
        extract(zip, partial);
        rmSync(path.join(partial, 'module.zip'));
    });
    return folder;
}
