// Échantillon de la liste intégrée sur le contenu réel des modules de règles : une entrée par forme
// (`feet`, `rate`, `ask`), l'entrée trouvée par l'audit, et une ancienne fausse détection de l'amont.
import type { Page } from '@playwright/test';
import { BUILTIN_MOVEMENTS } from '../../src/module/movement/builtin-list';
import { builtinKey } from '../../src/module/movement/engine';
import { refill, walkSpeed } from './actions';
import { CHARACTER } from './constants';
import { findContent, importContent, upstreamDetects, type Found } from './content';
import { expect, test } from './fixtures';
import { moduleErrors, type Session } from './foundry';
import { answerPopup, closeWindows, movementPopup, newFight, state, useAction } from './play';

const HANDBOOK = /^cosmere-rpg-stormlight-handbook\./;

interface Sample {
    label: string;
    key: string;
    kind: Found['kind'];
    pack: RegExp;
    /** Montant attendu en pieds, d'après la vitesse de marche ; `null` : rien. */
    feet: (speed: number) => number | null;
    /** La popup, préremplie en cases. */
    prefill?: string;
    cost: 'actions' | 'reactions';
}

const SAMPLES: Sample[] = [
    {
        label: 'montant fixe (feet)',
        key: '1ee7c75b8367209932f1773b0cc29b48c032904cb3701131b83f5cfe3c852553',
        kind: 'Item',
        pack: HANDBOOK,
        feet: () => 5,
        cost: 'actions',
    },
    {
        label: 'fraction de la vitesse (rate)',
        key: 'c6516e65e21393095be78d0516885b415031501a051a8c706d7749d4e7d59f68',
        kind: 'Item',
        pack: HANDBOOK,
        feet: (speed) => speed / 4,
        cost: 'actions',
    },
    {
        label: 'montant variable (ask), adversaire importé tel quel',
        key: 'ea8c1a1468a419a5d8966987f8b26f970379a8ba98cdcc1210566d39915424fd',
        kind: 'Actor',
        pack: /^cosmere-rpg-stormlight-worldguide\./,
        feet: () => 40,
        prefill: '8',
        cost: 'actions',
    },
    {
        label: "entrée ajoutée par l'audit, réaction d'un adversaire importé tel quel",
        key: 'a8534250ff0df0efea2433ddac6346981a37bd63e7d88cf66f94ada3ae82e494',
        kind: 'Actor',
        pack: /^cosmere-rpg-mistborn-worldguide\./,
        feet: () => 50,
        cost: 'reactions',
    },
];

/** Surge que l'amont prenait pour un déplacement de son auteur : absente de la liste. */
const OLD_FALSE_DETECTION = '13b324eb';

test.describe('contenu réel', () => {
    for (const sample of SAMPLES) {
        for (const role of ['MJ', 'joueur'] as const) {
            // Le joueur n'a pas les adversaires.
            if (role === 'joueur' && sample.kind === 'Actor') continue;

            test(`${sample.label}, en ${role}`, async ({ gmSession, playerSession }) => {
                const gm = gmSession.page;
                const session: Session = role === 'MJ' ? gmSession : playerSession;
                const page = session.page;
                const errorsBefore = moduleErrors(session).length;
                expect(Object.keys(BUILTIN_MOVEMENTS)).toContain(sample.key);

                const found = await findContent(gm, sample.key, sample.kind, sample.pack);
                const { actorName, actionId } = await importContent(gm, found, sample.key);
                if (actorName === CHARACTER) await refill(gm);
                const fight = await newFight(gm, actorName);
                const speed = actorName === CHARACTER ? await walkSpeed(gm) : 0;
                const feet = sample.feet(speed)!;

                try {
                    const seen = await useAction(page, fight, actionId);
                    if (sample.prefill !== undefined) {
                        expect(seen.at(-1)).toBe('movement');
                        await expect(movementPopup(page).locator('input[name="squares"]')).toHaveValue(sample.prefill);
                        await answerPopup(page, { squares: sample.prefill });
                    } else {
                        expect(seen).not.toContain('movement');
                    }
                    await expect.poll(() => state(gm, fight)).toMatchObject({ walk: feet });
                    const after = (await state(gm, fight))!;
                    expect(after[sample.cost]).toBeLessThan(sample.cost === 'actions' ? 3 : 1);
                    expect(moduleErrors(session).length).toBe(errorsBefore);
                } finally {
                    await closeWindows(page);
                }
            });
        }
    }

    for (const role of ['MJ', 'joueur'] as const) {
        test(`ancienne fausse détection : rien, en ${role}`, async ({ gmSession, playerSession }) => {
            const gm: Page = gmSession.page;
            const session: Session = role === 'MJ' ? gmSession : playerSession;
            const page = session.page;
            const found = await findContentByPrefix(gm);
            const { actorName, actionId, description } = await importContent(gm, found.found, found.key);
            expect(upstreamDetects(description), "l'amont lisait un déplacement dans ce texte").toBe(true);
            await refill(gm);
            const fight = await newFight(gm, actorName);
            try {
                await useAction(page, fight, actionId);
                await page.waitForTimeout(1500);
                await expect(movementPopup(page)).toHaveCount(0);
                await expect.poll(() => state(gm, fight)).toMatchObject({ walk: 0, fly: 0 });
            } finally {
                await closeWindows(page);
            }
        });
    }
});

/** La clé complète n'est pas dans la liste : on la retrouve par son préfixe parmi les actions du livre. */
async function findContentByPrefix(gm: Page): Promise<{ found: Found; key: string }> {
    const keys = await gm.evaluate(async (pack) => {
        const ids: string[] = [];
        for (const collection of game.packs) {
            if (!new RegExp(pack).test(collection.collection) || collection.documentName !== 'Item') continue;
            for (const document of await collection.getDocuments()) {
                for (const action of document.type === 'action' ? [document] : [...(document.actions ?? [])]) {
                    ids.push(action.system.id);
                }
            }
        }
        return ids;
    }, HANDBOOK.source);
    const key = keys.map(builtinKey).find((k) => k.startsWith(OLD_FALSE_DETECTION));
    if (!key) throw new Error('ancienne fausse détection absente du contenu');
    expect(Object.keys(BUILTIN_MOVEMENTS)).not.toContain(key);
    return { found: await findContent(gm, key, 'Item', HANDBOOK), key };
}
