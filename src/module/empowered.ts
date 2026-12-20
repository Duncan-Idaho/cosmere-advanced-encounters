// Empowered : l'investiture revient au maximum au début de chaque tour et au lancement de la rencontre.
import { MODULE_ID } from '@module/constants';
import { getModuleSetting, SETTINGS } from '@module/settings';

const STATUS = 'empowered';

const applies = () => !!getModuleSetting(SETTINGS.EMPOWERED_REFILL_INVESTITURE);

/** Le personnage est Empowered et son investiture n'est pas pleine : renvoie la valeur à écrire, sinon rien. */
function missingInvestiture(actor: any): { max: number } | undefined {
    if (!actor?.statuses?.has(STATUS)) return undefined;
    const inv = actor.system?.resources?.inv;
    const max = inv?.max?.value ?? inv?.max;
    const value = inv?.value;
    if (typeof max !== 'number' || !(max > 0) || typeof value !== 'number' || value >= max) return undefined;
    return { max };
}

async function refill(actor: any, max: number): Promise<void> {
    await actor.update({ 'system.resources.inv.value': max });
}

function say(names: string[], key: string) {
    const g = game as any;
    const content = g.i18n.format(`${MODULE_ID}.empowered.${key}`, {
        actors: foundry.utils.escapeHTML(names.join(', ')),
    });
    return (ChatMessage as any).create({ content });
}

/** Début du tour d'un combattant (le MJ actif seulement) : un message par tour rempli. */
export async function refillAtTurnStart(combatant: any): Promise<void> {
    if (!applies()) return;
    const actor = combatant?.actor;
    const missing = missingInvestiture(actor);
    if (!missing) return;
    await refill(actor, missing.max);
    await say([combatant.name ?? actor.name], 'turn');
}

/** Lancement de la rencontre (le MJ actif seulement) : chaque acteur une fois, un seul message. */
export async function refillAtCombatStart(combat: any): Promise<void> {
    if (!applies()) return;
    const done = new Set<any>();
    const names: string[] = [];
    for (const combatant of combat.combatants) {
        const actor = combatant.actor;
        if (!actor || done.has(actor)) continue;
        done.add(actor);
        const missing = missingInvestiture(actor);
        if (!missing) continue;
        await refill(actor, missing.max);
        names.push(combatant.name ?? actor.name);
    }
    if (names.length) await say(names, 'start');
}
