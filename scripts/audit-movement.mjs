// Audit des actions qui déplacent leur auteur : aucune ne doit passer sans relecture quand le système ou les modules
// de contenu changent. À lancer à la main (hors CI) sur un poste qui a les modules à jour.
//
//   npm run audit:movement -- <dossier> [<dossier>…] [--rapport <fichier>]
//
// <dossier> : un dossier `Data` de Foundry (système `cosmere-rpg` et modules `cosmere-rpg-*`), ou le dossier d'un
// système ou d'un module. Les compendiums sont copiés dans un dossier temporaire : la source n'est jamais ouverte.
// Code de sortie : 0 rien à relire, 1 des actions à relire, 2 audit impossible.
// Le script n'écrit que le rapport (hors dépôt : il cite le contenu). Une relecture s'inscrit à la main, dans
// src/module/movement/builtin-list.ts (déplace) ou scripts/movement-reviewed.json (sans déplacement).
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ClassicLevel } from 'classic-level';
import ts from 'typescript';
import { audit, extractActions, renderReport, renderSummary } from './movement-audit-core.mjs';

const DEPOT = fileURLToPath(new URL('..', import.meta.url));
const USAGE = 'Usage : node scripts/audit-movement.mjs <dossier de données ou de paquet>… [--rapport <fichier>]';

const manifeste = (dossier) =>
    ['system.json', 'module.json'].map((f) => join(dossier, f)).find((f) => existsSync(f));

/** Paquets (système, modules) d'un dossier donné en argument. */
function paquetsDe(dossier) {
    if (manifeste(dossier)) return [dossier];
    const sous = (nom, filtre) => {
        const parent = join(dossier, nom);
        if (!existsSync(parent)) return [];
        return readdirSync(parent)
            .filter(filtre)
            .map((n) => join(parent, n))
            .filter(manifeste);
    };
    const trouves = [
        ...sous('systems', (n) => n === 'cosmere-rpg'),
        ...sous('modules', (n) => n.startsWith('cosmere-rpg-')),
    ];
    if (!trouves.length) throw new Error(`${dossier} : ni système ni module Cosmere`);
    return trouves;
}

/** Documents Item (y compris ceux des acteurs) des compendiums d'un paquet, lus sur une copie. */
async function documentsDe(paquet, nom, temporaire) {
    const documents = [];
    const packs = join(paquet, 'packs');
    if (!existsSync(packs)) return documents;
    for (const entree of readdirSync(packs, { withFileTypes: true })) {
        if (!entree.isDirectory() || !existsSync(join(packs, entree.name, 'CURRENT'))) continue;
        const copie = mkdtempSync(join(temporaire, 'pack-'));
        cpSync(join(packs, entree.name), copie, { recursive: true, filter: (f) => basename(f) !== 'LOCK' });
        const base = new ClassicLevel(copie, { valueEncoding: 'json' });
        try {
            const acteurs = new Map();
            const objets = [];
            for await (const [cle, valeur] of base.iterator()) {
                if (cle.startsWith('!actors!')) acteurs.set(cle.slice('!actors!'.length), valeur.name);
                else if (cle.startsWith('!items!') || cle.startsWith('!actors.items!')) objets.push([cle, valeur]);
            }
            for (const [cle, value] of objets) {
                const owner = cle.startsWith('!actors.items!') ? (acteurs.get(cle.split('!')[2].split('.')[0]) ?? null) : null;
                documents.push({ pack: `${nom}.${entree.name}`, owner, value });
            }
        } finally {
            await base.close();
        }
    }
    return documents;
}

/** La liste intégrée, lue dans sa source TypeScript. */
async function listeIntegree() {
    const source = readFileSync(join(DEPOT, 'src/module/movement/builtin-list.ts'), 'utf8');
    const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext } });
    return (await import(`data:text/javascript,${encodeURIComponent(outputText)}`)).BUILTIN_MOVEMENTS;
}

const dansLeDepot = (fichier) => {
    const chemin = relative(DEPOT, fichier);
    return !chemin.startsWith('..') && !isAbsolute(chemin);
};

async function main() {
    const { values, positionals } = parseArgs({
        allowPositionals: true,
        options: { rapport: { type: 'string' }, help: { type: 'boolean' } },
    });
    if (values.help) return console.log(USAGE), 0;
    if (!positionals.length) throw new Error(USAGE);
    const rapport = resolve(values.rapport ?? join(homedir(), 'gw', 'cache', 'audit-deplacement', 'rapport.md'));
    if (dansLeDepot(rapport)) throw new Error('le rapport cite du contenu sous licence : choisir un chemin hors du dépôt');

    const builtin = await listeIntegree();
    const reviewed = JSON.parse(readFileSync(join(DEPOT, 'scripts/movement-reviewed.json'), 'utf8'));

    const temporaire = mkdtempSync(join(tmpdir(), 'audit-deplacement-'));
    const paquets = [];
    const documents = [];
    try {
        for (const dossier of positionals.flatMap((d) => paquetsDe(resolve(d)))) {
            const { id, version } = JSON.parse(readFileSync(manifeste(dossier), 'utf8'));
            if (paquets.some((p) => p.id === id)) throw new Error(`${id} : donné deux fois`);
            paquets.push({ id, version });
            for (const document of await documentsDe(dossier, id, temporaire)) documents.push(document);
        }
    } finally {
        rmSync(temporaire, { recursive: true, force: true });
    }

    const actions = extractActions(documents);
    if (!actions.length) throw new Error('aucune action activable lue : format des données changé ?');
    const resultat = audit(actions, builtin, reviewed);

    mkdirSync(dirname(rapport), { recursive: true });
    writeFileSync(rapport, renderReport(resultat, paquets));
    console.log(`Paquets : ${paquets.map((p) => `${p.id} ${p.version}`).join(', ')}`);
    console.log(renderSummary(resultat));
    console.log(`Rapport (hors dépôt) : ${rapport}`);
    return resultat.findings.length ? 1 : 0;
}

process.exitCode = await main().catch((erreur) => {
    console.error(erreur.message);
    return 2;
});
