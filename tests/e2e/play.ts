// Le geste du joueur et l'état du combat, vus depuis une page.
// Le geste : clic de la vraie souris sur « utiliser » dans la fiche, puis réponse aux dialogues du système.
// Aucun appel à `useItem` ni `use` : un essai qui saute les dialogues ne voit pas tout.
import { expect, type Locator, type Page } from '@playwright/test';
import { CHARACTER, MODULE_ID } from './constants';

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
        async ({ name, linked }) => {
            const g = game as any;
            const win = globalThis as any;
            for (const combat of [...g.combats]) await combat.delete();
            const scene = g.scenes.active;
            await scene.deleteEmbeddedDocuments('Token', scene.tokens.map((t: any) => t.id));

            const actor = g.actors.getName(name);
            const overrides = linked ? { actorLink: true } : {};
            const prototype = await actor.getTokenDocument({ x: 500, y: 500, ...overrides }, { parent: scene });
            const [token] = await scene.createEmbeddedDocuments('Token', [prototype.toObject()]);
            const combat = await win.Combat.create({ scene: scene.id, active: true });
            const [combatant] = await combat.createEmbeddedDocuments('Combatant', [
                { tokenId: token.id, sceneId: scene.id, actorId: actor.id },
            ]);
            await combat.startCombat();
            await combat.setCurrentTurnFromCombatant(combatant);
            return { combatantId: combatant.id as string, actorId: actor.id as string };
        },
        { name: actorName, linked: actorName === CHARACTER },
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
        await page.waitForTimeout(100);
    }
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
