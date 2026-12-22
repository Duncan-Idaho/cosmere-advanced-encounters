// Contenu réel des modules de règles, choisi par type et par empreinte de `system.id` : aucun nom ici.
import type { Page } from '@playwright/test';
import { builtinKey } from '../../src/module/movement/engine';
import { CHARACTER, CONTENT_MODULES, MARK } from './constants';

export interface Found {
    pack: string;
    documentId: string;
    /** `Item` : à poser sur le personnage ; `Actor` : adversaire à importer tel quel. */
    kind: 'Item' | 'Actor';
}

interface Candidate extends Found {
    systemId: string;
}

let index: Promise<Candidate[]> | undefined;

/** Toutes les actions des modules de règles, avec le document (objet ou acteur) qui les porte. */
function actionsOfContent(gm: Page): Promise<Candidate[]> {
    index ??= gm.evaluate(async (modules) => {
        const found: Candidate[] = [];
        for (const pack of game.packs) {
            const kind = pack.documentName;
            if (!modules.includes(pack.metadata.packageName) || (kind !== 'Item' && kind !== 'Actor')) continue;
            for (const document of await pack.getDocuments()) {
                const actions = document.type === 'action' ? [document] : [...(document.actions ?? [])];
                for (const action of actions) {
                    found.push({ pack: pack.collection, documentId: document.id, kind, systemId: action.system.id });
                }
            }
        }
        return found;
    }, CONTENT_MODULES);
    return index;
}

/** Le premier document (dans l'ordre des paquets et des identifiants) portant une action de cette empreinte. */
export async function findContent(
    gm: Page,
    key: string,
    kind: Found['kind'],
    pack: RegExp,
    keyOf: (systemId: string) => string = builtinKey,
): Promise<Found> {
    const matches = (await actionsOfContent(gm))
        .filter((c) => c.kind === kind && pack.test(c.pack) && keyOf(c.systemId) === key)
        .sort((a, b) => `${a.pack}/${a.documentId}`.localeCompare(`${b.pack}/${b.documentId}`));
    if (!matches.length) throw new Error(`contenu absent : ${kind} ${key} dans ${pack}`);
    return matches[0];
}

export interface Imported {
    actorName: string;
    /** Identifiant de l'objet « action » sur l'acteur. */
    actionId: string;
    description: string;
}

/** Pose l'objet sur le personnage, ou importe l'adversaire tel quel, puis retrouve l'action par empreinte. */
export async function importContent(
    gm: Page,
    found: Found,
    key: string,
    keyOf: (systemId: string) => string = builtinKey,
): Promise<Imported> {
    const { actorName, actions } = await gm.evaluate(
        async ({ pack, documentId, kind, character, mark }) => {
            const g = game as any;
            const collection = g.packs.get(pack);
            let actor;
            if (kind === 'Actor') {
                const source = await collection.getDocument(documentId);
                actor = g.actors.getName(source.name) ?? (await g.actors.importFromCompendium(collection, documentId, { flags: { ...source.flags, ...mark } }));
            } else {
                actor = g.actors.getName(character);
                const source = await collection.getDocument(documentId);
                await actor.createEmbeddedDocuments('Item', [{ ...source.toObject(), flags: { ...source.flags, ...mark } }]);
            }
            return {
                actorName: actor.name as string,
                actions: [...actor.actions].map((a: any) => ({
                    id: a.id as string,
                    systemId: a.system.id as string,
                    description: (a.system.description?.value ?? '') as string,
                })),
            };
        },
        { ...found, character: CHARACTER, mark: MARK },
    );
    const action = actions.find((a) => keyOf(a.systemId) === key);
    if (!action) throw new Error(`action absente après import : ${key}`);
    return { actorName, actionId: action.id, description: action.description };
}

/** La détection dans le texte de l'amont (1.3.1) : une phrase qui parle de « move » et d'une distance. */
export function upstreamDetects(description: string): boolean {
    return description
        .toLocaleLowerCase()
        .split('. ')
        .some((s) => s.includes('move') && !s.startsWith('if') && /movement\s+rate|\d+\s*feet/.test(s));
}
