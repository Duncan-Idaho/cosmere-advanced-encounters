// Actions posées sur le personnage : celles du système (retrouvées par empreinte) et des actions d'essai.
import type { Page } from '@playwright/test';
import { builtinKey } from '../../src/module/movement/engine';
import { CHARACTER, GENERATION, MARK } from './constants';

/** Entrées de la liste intégrée présentes dans le compendium du système : empreinte de leur identifiant. */
export const SYSTEM_FULL_SPEED = 'a192d6c73cbae6e076a32e0bb33114a66ff8cdf346d9b36fe87316f5a5bba04c';

/** Copie sur le personnage l'action du système de cette empreinte ; rend son identifiant d'objet. */
export async function systemAction(gm: Page, key: string): Promise<string> {
    const found: { id: string; systemId: string }[] = await gm.evaluate(async () => {
        const documents = await game.packs.get('cosmere-rpg.actions').getDocuments();
        return documents.map((d: any) => ({ id: d.id as string, systemId: d.system.id as string }));
    });
    const source = found.find((a) => builtinKey(a.systemId) === key);
    if (!source) throw new Error(`action du système absente : ${key}`);
    return gm.evaluate(
        async ({ id, name, mark }) => {
            const g = game as any;
            const document = await g.packs.get('cosmere-rpg.actions').getDocument(id);
            const actor = g.actors.getName(name);
            const present = actor.items.find((i: any) => i.system.id === document.system.id);
            if (present) return present.id as string;
            const [item] = await actor.createEmbeddedDocuments('Item', [{ ...document.toObject(), flags: { ...document.flags, ...mark } }]);
            return item.id as string;
        },
        { id: source.id, name: CHARACTER, mark: MARK },
    );
}

/** Action d'essai : une action, un focus et un test d'Athlétisme (deux dialogues du système). */
export async function testAction(gm: Page, systemId: string): Promise<string> {
    // En V14, le système (non porté) refuse des données partielles : on part d'une action complète.
    const base = GENERATION >= 14 ? await systemAction(gm, SYSTEM_FULL_SPEED) : null;
    return gm.evaluate(
        async ({ id, name, baseId, mark }) => {
            const actor = game.actors.getName(name);
            const present = actor.items.find((i: any) => i.system.id === id);
            if (present) return present.id as string;
            const [item] = await actor.createEmbeddedDocuments('Item', [
                (globalThis as any).foundry.utils.mergeObject(baseId ? actor.items.get(baseId).toObject() : {}, {
                    name: `Banc ${id}`,
                    type: 'action',
                    flags: mark,
                    system: {
                        id,
                        type: 'basic',
                        // Le texte parle de déplacement : l'amont, qui le lisait, aurait ajouté 30 pieds.
                        description: { value: '<p>You move up to 30 feet.</p>' },
                        activation: {
                            type: 'skill_test',
                            cost: { type: 'act', value: 1 },
                            consumption: [
                                {
                                    type: 'resource',
                                    resource: 'foc',
                                    value: { min: 1, max: 1 },
                                    // Comme le contenu : la ressource de l'acteur qui porte l'action.
                                    matchDocument: {
                                        steps: [{ target: 'ancestor', matchBy: 'document-type', documentType: 'Actor', matchMode: 'first' }],
                                    },
                                },
                            ],
                        },
                        skillTest: { skill: 'ath' },
                    },
                }),
            ]);
            return item.id as string;
        },
        { id: systemId, name: CHARACTER, baseId: base, mark: MARK },
    );
}

/** Rend au personnage tout son focus et son Investiture. */
export async function refill(gm: Page): Promise<void> {
    await gm.evaluate(async (name) => {
        await game.actors.getName(name).update({ 'system.resources.foc.value': 12, 'system.resources.inv.value': 12 });
    }, CHARACTER);
}

export function walkSpeed(page: Page): Promise<number> {
    return page.evaluate((name) => game.actors.getName(name).system.movement.walk.rate.value as number, CHARACTER);
}
