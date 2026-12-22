// Modules du banc qui ne viennent pas du service (Quench, Cosmere Advanced Cards) et système pour Foundry 14 :
// téléchargés une fois dans .cache/, somme SHA256 vérifiée, puis liés dans l'instance.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const TAR = path.join(process.env.SystemRoot!, 'System32', 'tar.exe');
// Cosmere Advanced Cards, pour l'essai avec les deux modules (`playwright.cards.config.ts`) : sa carte « retirer Unconscious ».
/** Dernière release de Cosmere Advanced Cards ; le tag n'a pas toujours le préfixe « v » (0.4.0 : v0.4.0, 0.5.x : 0.5.x). */
const CARDS = { version: '0.5.1', tag: '0.5.1', sha256: '12fbaa16709ac8f3ff6471ca9db40db40c42b495a315f7e46b1d8e143c70db12' };
const QUENCH = { version: '0.10.0', sha256: 'd0403332fe9d28e666b2b82c280ad070c71b41cb85744c0ab879857c28d32866' };
// Version publiée du système, sans version V14 : voir `forceSystem` (instance.ts).
const SYSTEM = { version: '3.1.2', sha256: '38eefcdfee33c207168eb91bb99dad21dbd026972820059c672559de3faf9fe1' };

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

    const partial = `${folder}.part`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    writeFileSync(path.join(partial, 'module.zip'), zip);
    execFileSync(TAR, ['-xf', path.join(partial, 'module.zip'), '-C', partial]);
    rmSync(folder, { recursive: true, force: true });
    renameSync(partial, folder);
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

    const partial = `${folder}.part`;
    rmSync(partial, { recursive: true, force: true });
    mkdirSync(partial, { recursive: true });
    writeFileSync(path.join(partial, 'module.zip'), zip);
    execFileSync(TAR, ['-xf', path.join(partial, 'module.zip'), '-C', partial]);
    rmSync(path.join(partial, 'module.zip'));
    rmSync(folder, { recursive: true, force: true });
    renameSync(partial, folder);
    return folder;
}

/** Télécharge le système (une fois, somme vérifiée) et rend son zip. */
export async function fetchSystem(): Promise<string> {
    const zipPath = path.resolve('.cache', `cosmere-rpg-${SYSTEM.version}.zip`);
    if (!existsSync(zipPath)) {
        const tag = `release-${SYSTEM.version}`;
        const url = `https://github.com/the-metalworks/cosmere-rpg/releases/download/${tag}/cosmere-rpg-${tag}.zip`;
        const response = await fetch(url);
        if (!response.ok) throw new Error(`Système : ${url} répond ${response.status}`);
        mkdirSync(path.dirname(zipPath), { recursive: true });
        writeFileSync(`${zipPath}.part`, Buffer.from(await response.arrayBuffer()));
        renameSync(`${zipPath}.part`, zipPath);
    }
    const sha256 = createHash('sha256').update(readFileSync(zipPath)).digest('hex');
    if (sha256 !== SYSTEM.sha256) throw new Error(`Système : somme SHA256 inattendue (${sha256})`);
    return zipPath;
}
