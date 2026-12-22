// Écriture dans .cache/ partagée par des bancs lancés en même temps : chacun prépare son propre temporaire, puis le
// renomme à sa place. Une destination n'est créée que par ce renommage : si elle est là et complète, on la garde.
import { existsSync, mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';

/** Installe `folder`, rempli par `fill` ; `marker` est un fichier dont la présence dit que le dossier est complet. */
export async function installDir(folder: string, marker: string, fill: (partial: string) => void | Promise<void>): Promise<void> {
    mkdirSync(path.dirname(folder), { recursive: true });
    const partial = mkdtempSync(`${folder}.part-`);
    const complete = () => existsSync(path.join(folder, marker));
    try {
        await fill(partial);
        if (complete()) return;
        try {
            renameSync(partial, folder);
        } catch {
            if (complete()) return;
            // Reste incomplet d'une ancienne tentative.
            rmSync(folder, { recursive: true, force: true });
            try {
                renameSync(partial, folder);
            } catch (error) {
                if (!complete()) throw error;
            }
        }
    } finally {
        rmSync(partial, { recursive: true, force: true });
    }
}

/** Écrit `file` d'un coup : un autre banc ne le voit jamais à moitié écrit. */
export function installFile(file: string, content: Buffer): void {
    mkdirSync(path.dirname(file), { recursive: true });
    const partial = `${file}.part-${process.pid}`;
    try {
        writeFileSync(partial, content);
        try {
            renameSync(partial, file);
        } catch (error) {
            // Windows refuse de remplacer un fichier qu'un autre banc est en train de lire.
            if (!existsSync(file)) throw error;
        }
    } finally {
        rmSync(partial, { force: true });
    }
}
