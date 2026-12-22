// Instance Foundry de test propre au module (tests/e2e/lanceur/instance.ps1) : lancement, port, arrêt par pid.
// Seulement pour ce que le service de bancs ne sait pas faire : Foundry 14 (système forcé) et l'essai de release
// (installation depuis l'écran de configuration, dossier de l'instance lu sur le disque). Le banc courant passe par
// le service (global-setup.ts).
// Les données restent sous la racine du lanceur (FOUNDRY_TEST_ROOT), jamais dans le profil Foundry de la machine.
// Modèle : Duncan-Idaho/cosmere-encounter-hud, tests/e2e/instance.ts (9b90d1a).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { GENERATION, WORLD } from './constants';

const LAUNCHER = path.resolve('tests/e2e/lanceur/instance.ps1');
const TAR = path.join(process.env.SystemRoot!, 'System32', 'tar.exe');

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
