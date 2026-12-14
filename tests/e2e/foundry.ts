// Connexion à Foundry, sur le modèle des tests Playwright du système Cosmere
// (the-metalworks/cosmere-rpg, src/tests/playwright, licence MIT, copyright (c) 2025 The Metalworks).
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { MODULE_ID } from './constants';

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

export const moduleErrors = (session: Session) => session.errors.filter((e) => e.includes(MODULE_ID));

export async function waitForReady(page: Page): Promise<void> {
    await page.waitForFunction(() => typeof game !== 'undefined' && game.ready === true, null, { timeout: 90_000 });
}

/** Ouvre un navigateur séparé (donc une session Foundry séparée) et rejoint le monde. */
export async function join(browser: Browser, baseURL: string, userName: string, { canvas = false } = {}): Promise<Session> {
    const context = await browser.newContext({ baseURL, viewport: VIEWPORT });
    // Réglage client : posé avant le chargement, il évite un rechargement.
    await context.addInitScript((noCanvas) => localStorage.setItem('core.noCanvas', noCanvas), String(!canvas));
    await context.addInitScript((css) => {
        const doc = (globalThis as any).document;
        doc.addEventListener('DOMContentLoaded', () => {
            const style = doc.createElement('style');
            style.textContent = css;
            doc.head.append(style);
        });
    }, STILL_CONTROLS);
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
