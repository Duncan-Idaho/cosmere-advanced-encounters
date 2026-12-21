// Connexion à Foundry, sur le modèle des tests Playwright du système Cosmere
// (the-metalworks/cosmere-rpg, src/tests/playwright, licence MIT, copyright (c) 2025 The Metalworks).
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { FIXTURES_ID, MODULE_ID } from './constants';

/** Foundry refuse les écrans trop petits. */
export const VIEWPORT = { width: 1600, height: 900 };

export interface Session {
    context: BrowserContext;
    page: Page;
    /** Erreurs de la console et de la page, avec leur source. */
    errors: string[];
}

// Le système fait tourner sans fin « Activate Turn » tant que la souris est dessus. Elle y reste d'un essai à
// l'autre, et un bouton qui tourne n'est jamais « stable » pour Playwright : le clic attend jusqu'au dépassement.
// Seule la rotation est coupée ; le clic reste celui de la vraie souris.
const STILL_CONTROLS = '.combat-tracker .combatant-turn-finish-control { animation: none !important; }';

/** Pose la feuille de style au chargement de chaque page (rechargements compris). */
function addStyle(css: string): void {
    const doc = (globalThis as any).document;
    doc.addEventListener('DOMContentLoaded', () => {
        const style = doc.createElement('style');
        style.textContent = css;
        doc.head.append(style);
    });
}

/** Session du kit (connectée, page chargée) vue comme une session du module : rotation coupée, erreurs. */
export async function stillControls(session: { context: BrowserContext; page: Page; erreurs: string[] }): Promise<Session> {
    await session.context.addInitScript(addStyle, STILL_CONTROLS);
    await session.page.addStyleTag({ content: STILL_CONTROLS });
    return { context: session.context, page: session.page, errors: session.erreurs };
}

/**
 * Attend que les gestionnaires de hooks asynchrones de chaque page aient fini (module d'essai, `api.idle()`) : pour
 * vérifier que « rien ne se passe » après un geste, sans attente fixe. Appeler une fois que le geste a atteint la page
 * (par exemple après un `expect.poll` sur son effet visible chez le MJ).
 */
export async function settled(...pages: Page[]): Promise<void> {
    for (const page of pages) {
        await page.evaluate((id) => (globalThis as any).game.modules.get(id).api.idle(), FIXTURES_ID);
    }
}

/** Laisse passer deux images du canevas : ce qu'un changement de document doit redessiner l'est. */
export async function nextFrames(page: Page): Promise<void> {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

export const moduleErrors = (session: Session) => session.errors.filter((e) => e.includes(MODULE_ID));

export async function waitForReady(page: Page): Promise<void> {
    await page.waitForFunction(() => typeof game !== 'undefined' && game.ready === true, null, { timeout: 90_000 });
}

/** Ouvre un navigateur séparé (donc une session Foundry séparée) et rejoint le monde ; hors kit : essai de release. */
export async function join(browser: Browser, baseURL: string, userName: string, { canvas = false } = {}): Promise<Session> {
    const context = await browser.newContext({ baseURL, viewport: VIEWPORT });
    // Réglage client : posé avant le chargement, il évite un rechargement.
    await context.addInitScript((noCanvas) => localStorage.setItem('core.noCanvas', noCanvas), String(!canvas));
    await context.addInitScript(addStyle, STILL_CONTROLS);
    const page = await context.newPage();

    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.stack ?? error.message));
    page.on('console', (message) => {
        if (message.type() === 'error') errors.push(`${message.text()} (${message.location().url})`);
    });

    await page.goto('/join');
    // `userid` en V13, `userId` en V14.
    await page.selectOption('select[name="userid" i]', { label: userName });
    await page.click('button[name="join"]');
    await waitForReady(page);
    return { context, page, errors };
}

/** Quitte proprement : sans déconnexion, l'utilisateur reste « pris » sur la page de connexion. */
export async function leave({ context }: Session): Promise<void> {
    await context.close();
}
