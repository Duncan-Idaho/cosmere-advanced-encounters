// Instance Foundry de test propre au module (tests/e2e/lanceur/instance.ps1) : lancement, port, arrêt par pid.
// Seulement pour ce que le service de bancs ne sait pas faire : l'essai de release (installation depuis l'écran de
// configuration, dossier de l'instance lu sur le disque). Le banc courant passe par le service (global-setup.ts).
// Les données restent sous la racine du lanceur (FOUNDRY_TEST_ROOT), jamais dans le profil Foundry de la machine.
// Modèle : Duncan-Idaho/cosmere-encounter-hud, tests/e2e/instance.ts (9b90d1a).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { WORLD } from './constants';

const LAUNCHER = path.resolve('tests/e2e/lanceur/instance.ps1');

/** Un nom par dossier de travail : deux worktrees peuvent jouer leurs essais en même temps. */
export const INSTANCE_NAME =
    (process.env.E2E_INSTANCE ?? `cae-e2e-${createHash('sha256').update(process.cwd().toLowerCase()).digest('hex').slice(0, 8)}`) +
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
export function startInstance(modules: string[]): Instance {
    const name = `-Nom ${quote(INSTANCE_NAME)}`;
    const stop = () => {
        runInstanceScript(`arreter ${name}`);
    };

    try {
        // Supprimer d'abord : le monde est recréé à chaque lancement.
        runInstanceScript(`supprimer ${name}`);
        const link = modules.length ? ` -Module ${modules.map((dir) => quote(path.resolve(dir))).join(',')}` : '';
        runInstanceScript(`lancer ${name} -Monde ${quote(WORLD)}${link}`);

        const { port } = JSON.parse(readFileSync(path.join(instanceFolder(), 'instance.json'), 'utf8')) as { port: number };
        return { url: `http://127.0.0.1:${port}`, stop };
    } catch (error) {
        stop();
        throw error;
    }
}
