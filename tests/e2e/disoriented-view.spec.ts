// Disoriented : la vue du joueur dans les cas d'une vraie table (réglage coché dans l'interface, état posé au HUD du
// jeton, jeton qui voit loin, alliés observés, rechargement, changement de scène, scène redessinée).
import type { Page } from '@playwright/test';
import { CHARACTER, MARK, MODULE_ID, PLAYER } from './constants';
import { expect, test } from './fixtures';
import { moduleErrors, nextFrames, settled, waitForReady, type Session } from './foundry';

const OTHER_SCENE = 'Autre scène';
const ALLY = 'Allié';
const TARGET = 'Cible';
const NEAR = 1100;
const FAR = 1600;

/** Le personnage au centre, une cible à 5 ft et une à 30 ft ; le réglage est décoché, aucun état. */
async function setUp(gm: Page, tokenVision: boolean) {
    await gm.evaluate(
        async ({ character, tokenVision, moduleId, mark, target, other }) => {
            const g = game as any;
            const win = globalThis as any;
            const actor = g.actors.getName(character);
            await g.settings.set(moduleId, 'disorientedVision', false);
            for (const status of [...actor.statuses]) await actor.toggleStatusEffect(status, { active: false });
            const scene = g.scenes.getName('Scène démo');
            await scene.update({ tokenVision, 'environment.globalLight.enabled': true, fog: { exploration: false } });
            await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));
            await actor.update({ 'system.attributes.awa.value': 2 });
            const enemy = await win.Actor.create({ name: target, type: 'adversary', ownership: { default: 0 }, flags: mark });
            await win.Scene.create({
                name: other, width: 2000, height: 2000, padding: 0, tokenVision: false, ownership: { default: 2 },
                grid: { size: 100, distance: 5, units: 'ft' }, flags: mark,
            });
            const tokens = [];
            for (const [owner, x] of [[actor, 1000], [enemy, 1100], [enemy, 1600]] as const) {
                const doc = await owner.getTokenDocument({ x, y: 1000 }, { parent: scene });
                tokens.push({ ...doc.toObject(), flags: { ...doc.flags, ...mark } });
            }
            await scene.createEmbeddedDocuments('Token', tokens);
        },
        { character: CHARACTER, tokenVision, moduleId: MODULE_ID, mark: MARK, target: TARGET, other: OTHER_SCENE },
    );
}

const setStatus = (gm: Page, active: boolean, name = CHARACTER) =>
    gm.evaluate(async ({ name, active }) => void (await (game as any).actors.getName(name).toggleStatusEffect('disoriented', { active })), { name, active });

const setSetting = (gm: Page, on: boolean) =>
    gm.evaluate(async ({ id, on }) => void (await (game as any).settings.set(id, 'disorientedVision', on)), { id: MODULE_ID, on });

/** Un allié posé loin du personnage, à côté de la cible lointaine, avec le droit donné au joueur. */
const addAlly = (gm: Page, level: 'OBSERVER' | 'OWNER') =>
    gm.evaluate(
        async ({ level, player, name, mark }) => {
            const g = game as any;
            const win = globalThis as any;
            const ownership = { default: 0, [g.users.getName(player).id]: win.CONST.DOCUMENT_OWNERSHIP_LEVELS[level] };
            const ally = await win.Actor.create({ name, type: 'character', ownership, flags: mark });
            const scene = g.scenes.getName('Scène démo');
            const doc = await ally.getTokenDocument({ x: 1600, y: 1300 }, { parent: scene });
            await scene.createEmbeddedDocuments('Token', [{ ...doc.toObject(), flags: { ...doc.flags, ...mark } }]);
        },
        { level, player: PLAYER, name: ALLY, mark: MARK },
    );

const view = (page: Page, name: string) =>
    page.evaluate(async (name) => void (await (game as any).scenes.getName(name).view()), name);

const targets = (page: Page) =>
    page.evaluate(
        (name) =>
            (canvas as any).tokens.placeables
                .filter((t: any) => t.document.name === name && t.isVisible)
                .map((t: any) => t.document.x)
                .sort((a: number, b: number) => a - b),
        TARGET,
    );

/** La carte est-elle masquée hors de la vue (groupe de visibilité affiché) ? Et le grisé du module, est-il posé ? */
const mask = (page: Page) =>
    page.evaluate(() => ({
        masked: (canvas as any).visibility.visible,
        dimmed: (canvas as any).visibility.children.some((c: any) => c.name === 'cosmere-advanced-encounters.dimming'),
    }));

const sceneData = (gm: Page) => gm.evaluate(() => JSON.stringify((game as any).scenes.getName('Scène démo')._source.tokenVision));

/**
 * Enregistre la fenêtre des réglages. Selon la version du système (Cosmere 3.2.0, la première fois), Foundry propose
 * alors de recharger la page : accepter, et attendre la page du MJ rechargée. La fenêtre n'est pas exigée.
 */
async function saveSettings(gm: Page) {
    const settings = gm.locator('#settings-config');
    const reload = gm.locator('#reload-world-confirm');
    await settings.locator('button[type="submit"]').click();
    // La fenêtre des réglages reste ouverte tant que la question attend sa réponse.
    await expect.poll(async () => (await reload.isVisible()) || (await settings.count()) === 0).toBe(true);
    if (await reload.isVisible()) {
        const loaded = gm.waitForEvent('load');
        await reload.locator('button[data-action="yes"]').click();
        await loaded;
        await waitForReady(gm);
    }
    await expect(settings).toHaveCount(0);
}

for (const tokenVision of [false, true]) {
    test.describe(`vue Disoriented, scène ${tokenVision ? 'avec' : 'sans'} vision des jetons`, () => {
        let gm: Page;
        let player: Page;
        let gmSession: Session;
        let playerSession: Session;

        const quiet = async () => {
            await settled(gm, player);
            await nextFrames(player);
        };
        /** L'état attendu, atteint puis encore là une fois tout au repos. */
        const seen = async (expected: { targets: number[]; masked: boolean; dimmed: boolean }) => {
            const read = async () => ({ targets: await targets(player), ...(await mask(player)) });
            await expect.poll(read, { timeout: 8_000 }).toEqual(expected);
            await quiet();
            expect(await read()).toEqual(expected);
        };
        const reduced = () => seen({ targets: [NEAR], masked: true, dimmed: !tokenVision });
        const full = () => seen({ targets: [NEAR, FAR], masked: tokenVision, dimmed: false });

        test.beforeEach(async ({ gmSession: g, playerSession: p }) => {
            gmSession = g;
            playerSession = p;
            gm = g.page;
            player = p.page;
            await setUp(gm, tokenVision);
            await expect.poll(() => player.evaluate(() => (canvas as any).tokens?.placeables.length)).toBe(3);
            await player.evaluate(() => (canvas as any).tokens.releaseAll());
            await full();
        });

        test.afterEach(async () => {
            await setStatus(gm, false);
            await setSetting(gm, false);
            await view(player, 'Scène démo');
            await gm.evaluate(async () => {
                const scene = (game as any).scenes.getName('Scène démo');
                await scene.update({ tokenVision: false, backgroundColor: '#999999' });
            });
            await settled(gm, player);
            // Un échec peut laisser la vue du joueur bloquée : l'essai suivant part d'une page neuve.
            if (test.info().status !== test.info().expectedStatus) {
                await player.reload();
                await waitForReady(player);
            }
            expect(moduleErrors(gmSession)).toEqual([]);
            expect(moduleErrors(playerSession)).toEqual([]);
        });

        test('gestes du MJ : réglage coché dans l’interface, état posé puis retiré au HUD du jeton', async () => {
            // Première fois dans ce monde : aucun document de réglage.
            await gm.evaluate(async (key) => void (await (game as any).settings.storage.get('world').getSetting(key)?.delete()), `${MODULE_ID}.disorientedVision`);
            await gm.evaluate(async (id) => {
                const sheet = (game as any).settings.sheet;
                await sheet.render({ force: true });
                sheet.changeTab(id, 'categories');
            }, MODULE_ID);
            const box = gm.locator(`#settings-config [name="${MODULE_ID}.disorientedVision"]`);
            await box.click();
            await saveSettings(gm);

            const at = await gm.evaluate(async (name) => {
                const c = canvas as any;
                c.tokens.activate();
                const token = c.tokens.placeables.find((t: any) => t.document.name === name);
                await c.animatePan({ x: token.center.x, y: token.center.y, scale: 1, duration: 0 });
                const p = c.clientCoordinatesFromCanvas(token.center);
                return { x: p.x, y: p.y };
            }, CHARACTER);
            await gm.mouse.move(at.x, at.y);
            await gm.mouse.click(at.x, at.y, { button: 'right' });
            // Un seul HUD pour les deux gestes : un second clic droit trop proche serait un double-clic, qui ouvre la
            // configuration du jeton. Le HUD se redessine après l'état : la palette est rouverte si elle s'est fermée.
            const icon = gm.locator('#token-hud [data-status-id="disoriented"]');
            const toggle = async () => {
                await expect(async () => {
                    if (!(await icon.isVisible())) await gm.locator('#token-hud button[data-palette="effects"]').click({ timeout: 1_000 });
                    await expect(icon).toBeVisible({ timeout: 1_000 });
                }).toPass({ timeout: 20_000 });
                await icon.click();
            };
            await toggle();
            await reduced();
            await toggle();
            await full();
            await gm.evaluate(() => (canvas as any).tokens.hud.close());
        });

        test('réglage mis pour la première fois alors que l’état est déjà là', async () => {
            await gm.evaluate(async (key) => void (await (game as any).settings.storage.get('world').getSetting(key)?.delete()), `${MODULE_ID}.disorientedVision`);
            await setStatus(gm, true);
            await quiet();
            await full();
            await setSetting(gm, true);
            await reduced();
            await setSetting(gm, false);
            await full();
        });

        test('jeton qui voit loin (portée de vue sans limite) : réduit, puis rendu', async () => {
            const sight = () =>
                gm.evaluate((name) => (game as any).scenes.getName('Scène démo').tokens.getName(name)._source.sight.range, CHARACTER);
            await gm.evaluate(async (name) => void (await (game as any).scenes.getName('Scène démo').tokens.getName(name).update({ 'sight.range': null })), CHARACTER);
            await setSetting(gm, true);
            await setStatus(gm, true);
            await reduced();
            expect(await sight()).toBe(10);
            await setStatus(gm, false);
            await full();
            await expect.poll(sight).toBeNull();
        });

        test('allié observé (droit Observateur) : sa vue ne s’ajoute pas', async () => {
            await addAlly(gm, 'OBSERVER');
            await expect.poll(() => player.evaluate(() => (canvas as any).tokens.placeables.length)).toBe(4);
            await setSetting(gm, true);
            await setStatus(gm, true);
            await reduced();
            await setStatus(gm, false);
            await full();
        });

        test('deuxième jeton du joueur : sa vue revient quand il le sélectionne', async () => {
            await addAlly(gm, 'OWNER');
            await expect.poll(() => player.evaluate(() => (canvas as any).tokens.placeables.length)).toBe(4);
            // Foundry sélectionne d'office, chez son propriétaire, un jeton qui vient d'être posé.
            await expect.poll(() => player.evaluate(() => (canvas as any).tokens.controlled.length)).toBe(1);
            await player.evaluate(() => (canvas as any).tokens.releaseAll());
            await setSetting(gm, true);
            await setStatus(gm, true);
            await reduced();
            const control = (name: string) =>
                player.evaluate((name) => {
                    const c = canvas as any;
                    c.tokens.activate();
                    c.tokens.placeables.find((t: any) => t.document.name === name).control({ releaseOthers: true });
                }, name);
            await control(ALLY);
            await full();
            await control(CHARACTER);
            await reduced();
            await player.evaluate(() => (canvas as any).tokens.releaseAll());
            await reduced();
        });

        test('état d’un personnage que le joueur ne possède pas : il voit tout', async () => {
            await addAlly(gm, 'OBSERVER');
            await expect.poll(() => player.evaluate(() => (canvas as any).tokens.placeables.length)).toBe(4);
            await setSetting(gm, true);
            await setStatus(gm, true, ALLY);
            await quiet();
            await full();
        });

        test('rechargement, puis état retiré', async () => {
            await setSetting(gm, true);
            await setStatus(gm, true);
            await reduced();
            await player.reload();
            await waitForReady(player);
            await reduced();
            await setStatus(gm, false);
            await full();
            await player.reload();
            await waitForReady(player);
            await full();
            expect(await sceneData(gm)).toBe(String(tokenVision));
        });

        test('changement de scène et retour ; état retiré pendant l’absence', async () => {
            await setSetting(gm, true);
            await setStatus(gm, true);
            await reduced();
            await view(player, OTHER_SCENE);
            await expect.poll(() => mask(player)).toEqual({ masked: false, dimmed: false });
            await view(player, 'Scène démo');
            await reduced();
            await view(player, OTHER_SCENE);
            await setStatus(gm, false);
            await quiet();
            await view(player, 'Scène démo');
            await full();
        });

        test('scène redessinée pendant l’état : la vue reste réduite, puis revient', async () => {
            await setSetting(gm, true);
            await setStatus(gm, true);
            await reduced();
            await player.evaluate(async () => void (await (canvas as any).draw()));
            await reduced();
            await setStatus(gm, false);
            await full();
            expect(await player.evaluate(() => (canvas as any).scene.tokenVision)).toBe(tokenVision);
            expect(await sceneData(gm)).toBe(String(tokenVision));
        });
    });
}
