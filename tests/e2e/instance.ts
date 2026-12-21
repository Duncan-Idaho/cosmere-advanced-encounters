// Instance Foundry de test (tests/e2e/lanceur/instance.ps1) : lancement, port, arrêt par pid.
// Les données restent sous la racine du lanceur (FOUNDRY_TEST_ROOT), jamais dans le profil Foundry de la machine.
// Modèle : Duncan-Idaho/cosmere-encounter-hud, tests/e2e/instance.ts (9b90d1a).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { GENERATION, WORLD } from './constants';

const LAUNCHER = path.resolve('tests/e2e/lanceur/instance.ps1');
const TAR = path.join(process.env.SystemRoot!, 'System32', 'tar.exe');
// Cosmere Advanced Cards, pour l'essai avec les deux modules (`playwright.cards.config.ts`) : sa carte « retirer Unconscious ».
/** Dernière release de Cosmere Advanced Cards ; le tag n'a pas toujours le préfixe « v » (0.4.0 : v0.4.0, 0.5.x : 0.5.x). */
const CARDS = { version: '0.5.1', tag: '0.5.1', sha256: '12fbaa16709ac8f3ff6471ca9db40db40c42b495a315f7e46b1d8e143c70db12' };
const QUENCH = { version: '0.10.0', sha256: 'd0403332fe9d28e666b2b82c280ad070c71b41cb85744c0ab879857c28d32866' };
// Version publiée du système, sans version V14 : voir `forceSystem`.
const SYSTEM = { version: '3.1.2', sha256: '38eefcdfee33c207168eb91bb99dad21dbd026972820059c672559de3faf9fe1' };

/** Un nom par dossier de travail : deux worktrees peuvent jouer leurs essais en même temps. */
export const INSTANCE_NAME =
    (process.env.E2E_INSTANCE ?? `cae-e2e-${createHash('sha256').update(process.cwd().toLowerCase()).digest('hex').slice(0, 8)}`) +
    (GENERATION === 13 ? '' : `-v${GENERATION}`) +
    (process.env.E2E_CARDS ? '-cards' : '');

let root: string | undefined;
/** Racine des instances, telle que le lanceur la retient. */
const testRoot = () =>
    (root ??= execFileSync('pwsh', launcherCommand('racine'), { encoding: 'utf8' }).trim());

/** Dossier de l'instance : données Foundry, journal, fiche du serveur. */
export const instanceFolder = () => path.join(testRoot(), 'instances', INSTANCE_NAME);

export interface Instance {
    url: string;
    /** Arrête le serveur par son pid ; l'instance reste sur le disque pour le débogage. */
    stop(): void;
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

/**
 * Le système Cosmere n'a pas de version pour Foundry 14 : on installe sa version publiée dans l'instance d'essai
 * et on retire `compatibility.maximum` de son manifeste. Elle n'est pas portée : certaines fonctions du système y
 * cassent. Rien n'est redistribué, et les données de l'humain ne sont pas touchées.
 */
function forceSystem(zip: string): void {
    const target = path.join(instanceFolder(), 'donnees', 'Data', 'systems', 'cosmere-rpg');
    mkdirSync(target, { recursive: true });
    execFileSync(TAR, ['-xf', zip, '-C', target]);
    const manifest = path.join(target, 'system.json');
    const content = JSON.parse(readFileSync(manifest, 'utf8'));
    delete content.compatibility.maximum;
    writeFileSync(manifest, JSON.stringify(content, null, 2));

    // Le monde aussi : l'API de configuration de Foundry 14 refuse la création faite par `instance.ps1`.
    const world = path.join(instanceFolder(), 'donnees', 'Data', 'worlds', WORLD);
    mkdirSync(world, { recursive: true });
    writeFileSync(
        path.join(world, 'world.json'),
        JSON.stringify({
            id: WORLD,
            title: WORLD,
            system: 'cosmere-rpg',
            coreVersion: '14.371',
            compatibility: { minimum: '14', verified: '14' },
        }),
    );
}

const quote = (value: string) => `'${value.replaceAll("'", "''")}'`;

/** Commande PowerShell qui appelle le lanceur ; -Command et non -File : -File ne passe pas un tableau à -Module. */
const launcherCommand = (args: string) => [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `[Console]::OutputEncoding = [Text.UTF8Encoding]::new(); $ErrorActionPreference = 'Stop'; & ${quote(LAUNCHER)} ${args}`,
];

function runInstanceScript(args: string): void {
    execFileSync('pwsh', launcherCommand(args), { stdio: 'inherit', timeout: 600_000 });
}

/** Repart d'une instance neuve, lie les modules et démarre Foundry sur un port libre de 127.0.0.1. */
export function startInstance(
    modules: string[],
    { system }: { system?: string } = {},
): Instance {
    const name = `-Nom ${quote(INSTANCE_NAME)}`;
    const stop = () => {
        runInstanceScript(`arreter ${name}`);
    };

    try {
        // Supprimer d'abord : le monde est recréé à chaque lancement.
        runInstanceScript(`supprimer ${name}`);
        const link = modules.length ? ` -Module ${modules.map((dir) => quote(path.resolve(dir))).join(',')}` : '';
        if (system) forceSystem(system);
        const generation = GENERATION === 13 ? '' : ` -Generation ${GENERATION}`;
        runInstanceScript(`lancer ${name}${generation} -Monde ${quote(WORLD)}${link}`);

        const { port } = JSON.parse(readFileSync(path.join(instanceFolder(), 'instance.json'), 'utf8')) as { port: number };
        return { url: `http://127.0.0.1:${port}`, stop };
    } catch (error) {
        stop();
        throw error;
    }
}
