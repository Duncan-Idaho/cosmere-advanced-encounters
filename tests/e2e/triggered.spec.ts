// Action déclenchée par une autre, sur le contenu réel, jouée depuis la fiche, à la souris, en MJ puis en joueur.
// Les actions sont désignées par l'empreinte de leur identifiant (voir content.ts) : aucun nom ici.
import type { Page } from '@playwright/test';
import { refill } from './actions';
import { CHARACTER, GENERATION, MARK, MODULE_ID } from './constants';
import { findContent, importContent } from './content';
import { expect, test } from './fixtures';
import { moduleErrors, type Session, settledWithin } from './foundry';
import { answerDialogs, closeWindows, type Fight, newFight, openDialogs, useFromSheet } from './play';

const HANDBOOK = /^cosmere-rpg-(stormlight|mistborn)-handbook\./;

/** Premières actions et actions qu'elles déclenchent. */
const A = {
    cost2: 'b9966e5ac5e1d21b347b7e36b8e5fd45f099489b75d85b1e61c50c8f26ce6a17',
    free: '448930eec0261822fc17e35c421718bb8eedf12c3266781b4b9d923a080effbf',
    freeTarget: 'fdc80749a2cc01563918ac086531c70e2aef678695ebacefd0c510778034ead8',
    reaction: '0cfff6981fb36822840de345c5e9f0162f93baeb922a74429b35a271a626597f',
    reactionTarget: 'da8fc1f31c950d877024747c3c1fea37d2ef78448a3287e4c090adb556d296fc',
    loop: 'e5d7e8cb8a8ed0676aa1743c6b572322b3d28a5cb0e559c90bd5a521f421f534',
    paid1: '168a6ae328cbf2d806bf3ba37bf0a86e1a838c1ca27f0f57a5a37f1008e8b832',
    paid1Target: '6501d484daf209d5c9c9c35a2c819f35d004b14125e011b3284fdde924131d4a',
    paid2: '72e1c2c3ec8edce47886cdcd3bfb6c63c974d7411374e1d60571fd5a2b7990ab',
    paid3: '027828a1e6924c1ae2e4f2710c170ba89d0bfb8869a746d8dc1b23e2760ee9c4',
    adhesion: 'ef4e16094b9cf4d5337b0d95ebeb1d92ac0ed2947cd522059f4c19d34fe1e417',
    paid4: 'acfb2b65929283ff43f4d7646d08d407d36778d17aece3ddf0836c039ac5749e',
    chain: '7c9c79528a5b195ee964f1e59a17ef4061775ffdae54e714c89ee131ac58e9d2',
    chainMiddle: '36bb0a19b791b35a3bef620afd06a05b6a4e3bc8663f4da906a7bf26081a963c',
};

interface Case {
    label: string;
    root: string;
    /** Autres actions à poser sur le personnage (cibles du déclenchement). */
    others: string[];
    /** Une arme équipée, pour les talents qui frappent avec elle. */
    weapon?: boolean;
    /** Actions avant l'usage : 3 moins ce nombre sont déjà prises. */
    left?: number;
    expected: Record;
}

interface Record {
    act: number[];
    rea: number[];
    fre: number;
    spe: number;
}

const CASES: Case[] = [
    { label: 'action à 2 qui déclenche une attaque : 2 décomptées', root: A.cost2, others: [], weapon: true, expected: { act: [2, 0], rea: [], fre: 0, spe: 0 } },
    { label: 'action gratuite : 0', root: A.free, others: [A.freeTarget], expected: { act: [0], rea: [], fre: 1, spe: 0 } },
    { label: 'réaction : 1 réaction, 0 action', root: A.reaction, others: [A.reactionTarget], expected: { act: [0], rea: [1], fre: 0, spe: 0 } },
    { label: 'exception 1 : la seconde est décomptée', root: A.paid1, others: [A.paid1Target], expected: { act: [1], rea: [], fre: 0, spe: 1 } },
    { label: 'exception 2 : la seconde est décomptée', root: A.paid2, others: [A.adhesion], expected: { act: [1], rea: [], fre: 0, spe: 1 } },
    { label: 'exception 3 : la seconde est décomptée', root: A.paid3, others: [A.adhesion], expected: { act: [1], rea: [], fre: 0, spe: 1 } },
    { label: 'exception 4 : la seconde est décomptée', root: A.paid4, others: [], weapon: true, expected: { act: [1], rea: [], fre: 0, spe: 1 } },
    { label: 'chaîne de deux déclenchements : rien', root: A.chain, others: [A.chainMiddle, A.adhesion], expected: { act: [0], rea: [], fre: 0, spe: 2 } },
    { label: 'réglage « bloquer », plus aucune action : la seconde passe', root: A.free, others: [A.freeTarget], left: 0, expected: { act: [0], rea: [], fre: 1, spe: 0 } },
    { label: 'action qui se rappelle : une inscription', root: A.loop, others: [], expected: { act: [], rea: [], fre: 1, spe: 0 } },
];

const record = (page: Page, fight: Fight) =>
    page.evaluate(
        ({ id, moduleId }) => {
            const flags = (game as any).combat.combatants.get(id).flags[moduleId];
            const costs = (list: any[] | undefined) => (list ?? []).map((a) => a.cost as number);
            return {
                act: costs(flags.actionsUsed),
                rea: costs(flags.reactionsUsed),
                fre: (flags.freeActionsUsed ?? []).length as number,
                spe: (flags.specialActionsUsed ?? []).length as number,
            };
        },
        { id: fight.combatantId, moduleId: MODULE_ID },
    );

const setting = (gm: Page, value: string) =>
    gm.evaluate(({ moduleId, v }) => (game.settings as any).set(moduleId, 'checkActionUsability', v), { moduleId: MODULE_ID, v: value });

/** Une arme du système, équipée. */
const equipWeapon = (gm: Page) =>
    gm.evaluate(async ({ name, mark }) => {
        const actor = (game as any).actors.getName(name);
        const weapons = await (game as any).packs.get('cosmere-rpg.items').getDocuments({ type: 'weapon' });
        const source = weapons.sort((a: any, b: any) => a.id.localeCompare(b.id))[0].toObject();
        source.system.equipped = true;
        source.flags = { ...source.flags, ...mark };
        await actor.createEmbeddedDocuments('Item', [source]);
    }, { name: CHARACTER, mark: MARK });

const items = (gm: Page) => gm.evaluate((name) => (game as any).actors.getName(name).items.map((i: any) => i.id) as string[], CHARACTER);

test.describe('action déclenchée', () => {
    test.skip(GENERATION !== 13, 'contenu des modules de règles : Foundry 13 seulement');

    for (const c of CASES) {
        for (const role of ['MJ', 'joueur'] as const) {
            test(`${c.label}, en ${role}`, async ({ gmSession, playerSession }) => {
                const gm = gmSession.page;
                const session: Session = role === 'MJ' ? gmSession : playerSession;
                const page = session.page;
                const errorsBefore = moduleErrors(session).length;
                const itemsBefore = await items(gm);
                try {
                    await refill(gm);
                    // Un essai précédent peut laisser le personnage Surpris : son combat commencerait à 2 actions.
                    await gm.evaluate((name) => (game as any).actors.getName(name).toggleStatusEffect('surprised', { active: false }), CHARACTER);
                    await setting(gm, 'block');
                    if (c.weapon) await equipWeapon(gm);
                    for (const key of c.others) await importContent(gm, await findContent(gm, key, 'Item', HANDBOOK), key);
                    const root = await importContent(gm, await findContent(gm, c.root, 'Item', HANDBOOK), c.root);
                    const fight = await newFight(gm, CHARACTER);
                    await expect.poll(() => page.evaluate((id) => !!(game as any).combat?.combatants.get(id), fight.combatantId)).toBe(true);
                    if (c.left === 0) {
                        await gm.evaluate(async ({ id, moduleId }) => {
                            const combatant = (game as any).combat.combatants.get(id);
                            await combatant.setFlag(moduleId, 'actionsAvailableGroups', [{ max: 3, remaining: 0, used: 3, name: 'base' }]);
                        }, { id: fight.combatantId, moduleId: MODULE_ID });
                    }

                    // Un talent qui vise l'action du compendium ne trouve l'acteur que par le jeton sélectionné.
                    await page.evaluate((id) => (globalThis as any).canvas.tokens.placeables.find((t: any) => t.actor?.id === id)?.control(), fight.actorId);

                    await useFromSheet(page, fight, root.actionId);
                    // Fini quand l'inscription est faite, le MJ et le joueur au repos, et plus aucun dialogue ouvert :
                    // une action déclenchée ouvre les siens pendant ce repos, et la boucle y répond au tour suivant.
                    await answerDialogs(page, async () => {
                        const r = await record(page, fight);
                        if (r.act.length + r.rea.length + r.fre + r.spe === 0) return false;
                        if ((await openDialogs(page)) > 0) return false;
                        // Repos borné : un gestionnaire qui attend un dialogue ne finit qu'une fois celui-ci répondu.
                        if (!(await settledWithin(500, gm, page))) return false;
                        return (await openDialogs(page)) === 0;
                    });
                    await expect.poll(() => record(gm, fight)).toEqual(c.expected);
                    expect(moduleErrors(session).length).toBe(errorsBefore);
                } finally {
                    await closeWindows(page);
                    await setting(gm, 'warn');
                    const added = (await items(gm)).filter((id) => !itemsBefore.includes(id));
                    await gm.evaluate(
                        ({ name, ids }) => (game as any).actors.getName(name).deleteEmbeddedDocuments('Item', ids),
                        { name: CHARACTER, ids: added },
                    );
                }
            });
        }
    }
});
