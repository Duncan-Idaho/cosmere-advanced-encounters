// Le geste du joueur et l'état du combat, vus depuis une page.
// Le geste : clic de la vraie souris sur « utiliser » dans la fiche, puis réponse aux dialogues du système.
// Aucun appel à `useItem` ni `use` : un essai qui saute les dialogues ne voit pas tout.
import { expect, type Locator, type Page } from '@playwright/test';
import { CHARACTER, MARK, MODULE_ID } from './constants';

export interface Fight {
    combatantId: string;
    actorId: string;
}

/**
 * Combat neuf pour cet acteur (sans autre combattant), à son tour. L'acteur garde les réglages de son jeton :
 * un adversaire importé tel quel a un jeton non lié.
 */
export async function newFight(gm: Page, actorName = CHARACTER): Promise<Fight> {
    const fight = await gm.evaluate(
        async ({ name, linked, mark }) => {
            const g = game as any;
            const win = globalThis as any;
            for (const combat of [...g.combats]) await combat.delete();
            const scene = g.scenes.active;
            await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));

            const actor = g.actors.getName(name);
            const overrides = linked ? { actorLink: true } : {};
            const prototype = await actor.getTokenDocument({ x: 500, y: 500, ...overrides }, { parent: scene });
            const [token] = await scene.createEmbeddedDocuments('Token', [{ ...prototype.toObject(), flags: { ...prototype.flags, ...mark } }]);
            const combat = await win.Combat.create({ scene: scene.id, active: true });
            const [combatant] = await combat.createEmbeddedDocuments('Combatant', [
                { tokenId: token.id, sceneId: scene.id, actorId: actor.id },
            ]);
            await combat.startCombat();
            await combat.setCurrentTurnFromCombatant(combatant);
            return { combatantId: combatant.id as string, actorId: actor.id as string };
        },
        { name: actorName, linked: actorName === CHARACTER, mark: MARK },
    );
    await expect
        .poll(async () => state(gm, fight))
        .toEqual({ walk: 0, fly: 0, actions: 3, reactions: 1 });
    return fight;
}

export interface FightState {
    walk: number;
    fly: number;
    actions: number;
    reactions: number;
}

/** Budget de déplacement et actions restantes du combattant. */
export function state(page: Page, { combatantId }: Fight): Promise<FightState | null> {
    return page.evaluate(
        ({ id, moduleId }) => {
            const combatant = (game as any).combat?.combatants.get(id);
            if (!combatant) return null;
            const budget = combatant.getFlag(moduleId, 'remainingMovementFromLastAction') ?? {};
            const remaining = (flag: string) => combatant.getFlag(moduleId, flag)?.[0]?.remaining ?? -1;
            return {
                walk: budget.walk ?? 0,
                fly: budget.fly ?? 0,
                actions: remaining('actionsAvailableGroups'),
                reactions: remaining('reactionsAvailable'),
            };
        },
        { id: combatantId, moduleId: MODULE_ID },
    );
}

export const movementPopup = (page: Page): Locator => page.locator('.application:has(input[name="squares"])');

export type DialogKind = 'consume' | 'roll' | 'movement';

/** Ouvre la fiche du combattant et clique « utiliser » sur l'action, à la souris. */
export async function useFromSheet(page: Page, fight: Fight, actionId: string): Promise<void> {
    const sheetId = await page.evaluate(async (id) => {
        const actor = (game as any).combat.combatants.get(id).actor;
        await actor.sheet.render(true);
        return actor.sheet.id as string;
    }, fight.combatantId);
    const sheet = page.locator(`[id="${sheetId}"]`);
    await expect(sheet).toBeVisible();
    const tab = sheet.locator('nav [data-tab="actions"]').first();
    if (await tab.count()) await tab.click();
    const button = sheet.locator(`li[data-item-id="${actionId}"] [data-action="use-item"]`).first();
    await button.click();
}

/**
 * Répond, à la souris, aux dialogues du système jusqu'à ce que `done` soit vrai ou que la popup du module
 * s'ouvre. Rend les dialogues rencontrés, dans l'ordre.
 */
export async function answerDialogs(page: Page, done: () => Promise<boolean>): Promise<DialogKind[]> {
    const seen: DialogKind[] = [];
    const dialogs: [DialogKind, Locator][] = [
        ['consume', page.locator('[id$=".consume"] button[data-action="continue"]')],
        ['roll', page.locator('dialog.roll-configuration button[data-action="submit"]')],
    ];
    // Sans dialogue ni fin pendant 30 s : échec (une action qui se rappelle en ouvre beaucoup à la suite).
    let limit = Date.now() + 30_000;
    for (;;) {
        let answered = false;
        for (const [kind, button] of dialogs) {
            if ((await button.count()) > 0) {
                // Attendre la disparition de ce dialogue-là : une action déclenchée peut en ouvrir un pareil aussitôt.
                // `elementHandles` n'attend pas : le dialogue compté peut avoir disparu entre-temps.
                const [element] = await button.elementHandles();
                try {
                    await element!.click({ timeout: 5_000 });
                } catch {
                    // Dialogue remplacé avant le clic : le tour suivant de la boucle répond au nouveau.
                    answered = true;
                    continue;
                }
                seen.push(kind);
                await page.waitForFunction((node) => !node?.isConnected, element);
                answered = true;
            }
        }
        if (answered) {
            limit = Date.now() + 30_000;
            continue;
        }
        if ((await movementPopup(page).count()) > 0) return [...seen, 'movement'];
        if (await done()) return seen;
        if (Date.now() > limit) {
            // Ce que la page dit : notifications et fenêtres ouvertes.
            const context = await page.evaluate(() => {
                const g = globalThis as any;
                const notes = [...g.document.querySelectorAll('.notification')].map((n: any) => n.textContent.trim());
                const open = [...g.foundry.applications.instances.values()].map((a: any) => a.constructor.name);
                return JSON.stringify({ notes, open });
            });
            throw new Error(`dialogues du système : rien après ${seen.join(', ') || 'aucun dialogue'} ${context}`);
        }
        // Pas d'un sondage qui mêle la page (dialogues) et le monde (`done`) : une courte pause entre deux tours, pas
        // une attente d'état.
        await page.waitForTimeout(100);
    }
}

/** Dialogues du système ouverts dans la page (dépense, jet). */
export function openDialogs(page: Page): Promise<number> {
    return page.locator('[id$=".consume"], dialog.roll-configuration').count();
}

/** Utilise l'action et attend qu'elle soit décomptée (action, réaction, ou l'une des deux). */
export async function useAction(page: Page, fight: Fight, actionId: string): Promise<DialogKind[]> {
    // Un joueur peut recevoir le combat neuf après le MJ.
    await expect.poll(() => state(page, fight)).not.toBeNull();
    const before = (await state(page, fight))!;
    const counted = async () => {
        const now = (await state(page, fight))!;
        return now.actions < before.actions || now.reactions < before.reactions;
    };
    await useFromSheet(page, fight, actionId);
    const seen = await answerDialogs(page, counted);
    await expect.poll(counted).toBe(true);
    return seen;
}

/** Valide la popup avec ce nombre de cases (clavier et souris), ou répond « aucun ». */
export async function answerPopup(page: Page, answer: { squares: string } | 'none'): Promise<void> {
    const popup = movementPopup(page);
    if (answer === 'none') {
        await popup.locator('button[data-action="none"]').click();
    } else {
        await popup.locator('input[name="squares"]').fill(answer.squares);
        await popup.locator('button[data-action="add"]').click();
    }
    await expect(popup).toHaveCount(0);
}

/** Ferme la popup et les fiches restées ouvertes. */
export async function closeWindows(page: Page): Promise<void> {
    await page.evaluate(async () => {
        const g = globalThis as any;
        for (const app of [...g.foundry.applications.instances.values()]) {
            if (/ActorSheet|DialogV2|Dialog/.test(app.constructor.name)) await app.close();
        }
    });
}

/**
 * Glisse le jeton (le premier, sans `tokenId`) de `squares` cases vers la droite, à la souris. `waypoint` : à mi-chemin,
 * pose un point de passage (Ctrl + clic pendant le glissé).
 */
export async function dragToken(page: Page, squares: number, tokenId?: string, { waypoint = false } = {}): Promise<void> {
    await closeWindows(page);
    // La fiche, restée ouverte après l'action, recouvre le canevas.
    await page.evaluate(async () => {
        await (game as any).combat.combatant.actor.sheet.close();
    });
    const points = await page.evaluate(async ({ squares, tokenId }) => {
        const win = globalThis as any;
        const token = tokenId ? win.canvas.tokens.get(tokenId) : win.canvas.tokens.placeables[0];
        // Un long glissé reste centré : son arrivée ne passe pas sous la barre latérale.
        await win.canvas.animatePan({ x: token.center.x + Math.max(200, (squares * win.canvas.grid.size) / 2), y: token.center.y, scale: 1, duration: 0 });
        win.canvas.tokens.activate();
        // Seul ce jeton est glissé : un autre resté sélectionné serait glissé avec lui.
        win.canvas.tokens.releaseAll();
        const client = (x: number, y: number) => win.canvas.clientCoordinatesFromCanvas({ x, y });
        const { x, y } = token.center;
        return {
            id: token.id as string,
            from: client(x, y),
            to: client(x + squares * win.canvas.grid.size, y),
            // Coin du jeton à l'arrivée : l'aperçu du glissé doit y être avant de lâcher.
            target: token.document.x + squares * win.canvas.grid.size,
        };
    }, { squares, tokenId });
    // Canevas sans carte graphique, quelques images par seconde : chaque étape du geste attend que le canevas l'ait
    // prise (survol, glissé commencé, aperçu arrivé), pas une durée.
    // Le traitement de l'appui y dépasse les 500 ms de l'« appui long », qui annulerait le glissé : délai allongé.
    await page.evaluate(() => {
        (globalThis as any).foundry.canvas.interaction.MouseInteractionManager.LONG_PRESS_DURATION_MS = 60_000;
    });
    // Le survol naît d'une entrée : la souris vient toujours de hors du jeton (elle peut déjà être dessus, et un jeton
    // redessiné, par un état posé, perd son survol), et le
    // geste est refait si le canevas ne l'a pas pris.
    const hovered = async () => {
        await page.mouse.move(points.from.x - 150, points.from.y - 150);
        await page.mouse.move(points.from.x, points.from.y, { steps: 2 });
        return page
            .waitForFunction((id) => (globalThis as any).canvas.tokens.get(id)?.hover === true, points.id, { timeout: 2_000 })
            .then(() => true, () => false);
    };
    await expect.poll(hovered, { timeout: 10_000 }).toBe(true);
    await page.mouse.down();
    await page.mouse.move((points.from.x + points.to.x) / 2, points.to.y, { steps: 3 });
    const preview = (id: string) =>
        (globalThis as any).canvas.tokens.preview.children.find((c: any) => c._original?.id === id)?.document.x ?? null;
    await page.waitForFunction(`(${preview})(${JSON.stringify(points.id)}) !== null`, null, { timeout: 10_000 });
    if (waypoint) {
        // Lâcher avec Ctrl ne dépose pas le jeton : le clic suivant, Ctrl tenu, pose le point. Le jeton reste alors porté
        // par la souris, bouton relâché, jusqu'au prochain clic.
        await page.keyboard.down('Control');
        await page.mouse.up();
        await page.mouse.down();
        await page.mouse.up();
        await page.keyboard.up('Control');
    }
    await page.mouse.move(points.to.x, points.to.y, { steps: 3 });
    // Foundry ne traite pas un mouvement trop proche du précédent pendant un glissé : le dernier peut être ignoré et
    // l'aperçu rester en chemin. Il est redonné (un pixel de côté, puis la cible) jusqu'à l'arrivée de l'aperçu.
    const arrived = () =>
        page.evaluate(`Math.abs(((${preview})(${JSON.stringify(points.id)}) ?? -1e9) - ${points.target}) < 1`) as Promise<boolean>;
    await expect
        .poll(
            async () => {
                if (await arrived()) return true;
                await page.mouse.move(points.to.x + 1, points.to.y);
                await page.mouse.move(points.to.x, points.to.y);
                return arrived();
            },
            { timeout: 10_000 },
        )
        .toBe(true);
    if (waypoint) await page.mouse.down();
    await page.mouse.up();
}
