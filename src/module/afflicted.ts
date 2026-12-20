// Afflicted : les dégâts de chaque effet sont subis à la fin de chacun des tours du personnage.
import { MODULE_ID } from '@module/constants';
import { AfflictedBossTurnsOptions, getModuleSetting, SETTINGS } from '@module/settings';
import { applicableEffects, isActiveEffect } from '@module/surprised';

const STATUS = 'afflicted';
const TYPES = 'vital|energy|impact|keen|spirit';
const FORMULA = String.raw`\d+\s*d\s*\d+(?:\s*[+-]\s*\d+)?|\d+`;
const BEFORE = new RegExp(String.raw`\[\s*(${FORMULA})\s+(${TYPES})\s*\]`, 'i');
const AFTER = new RegExp(String.raw`\[\s*(${FORMULA})\s*\]\s*(${TYPES})\b`, 'i');

export interface AfflictedDamage {
    formula: string;
    damageType: string;
}

const applies = () => !!getModuleSetting(SETTINGS.AFFLICTED_DAMAGE);

/**
 * Les dégâts qu'un texte annonce entre crochets : « [1d4 vital] », « [[/r 1d4]] Vital » ou « [[damage 1d4 Vital]] ».
 * Un montant ou un type absent (« [vital damage equal to 3 + …] ») n'est pas lu : rien n'est inventé.
 */
export function parseAfflictedDamage(text: string): AfflictedDamage | undefined {
    const plain = String(text ?? '')
        .replace(/<[^>]*>/g, ' ')
        .replace(/\[\[\s*(?:\/(?:r|roll)|damage)?\s*/gi, '[')
        .replace(/\]\]/g, ']')
        .replace(/\b(?:average|damage)\b/gi, ' ');
    const before = BEFORE.exec(plain);
    const after = before ? null : AFTER.exec(plain);
    const found = before ?? after;
    if (!found) return undefined;
    return { formula: found[1].replace(/\s+/g, ''), damageType: found[2].toLowerCase() };
}

/** Les effets Afflicted en cours sur l'acteur, ceux de ses objets compris. */
export const afflictedEffects = (actor: any): any[] =>
    applicableEffects(actor).filter((e) => isActiveEffect(e) && e.statuses?.has(STATUS));

/** Un boss a deux tours : le réglage dit à la fin duquel les dégâts tombent ; les autres n'en ont qu'un. */
function endsHere(combatant: any): boolean {
    if (!combatant.isBoss) return true;
    const when = getModuleSetting<string>(SETTINGS.AFFLICTED_BOSS_TURNS);
    return when === AfflictedBossTurnsOptions.both || when === combatant.turnSpeed;
}

const effectText = (effect: any): string => `${effect.name ?? ''} ${effect.description ?? ''}`;

const escape = (text: string): string => foundry.utils.escapeHTML(text);

async function reminder(actorName: string, effect: any): Promise<void> {
    const g = game as any;
    await (ChatMessage as any).create({
        content: g.i18n.format(`${MODULE_ID}.afflicted.reminder`, {
            actor: escape(actorName),
            effect: escape(effect.name ?? ''),
        }),
    });
}

async function damage(actor: any, found: AfflictedDamage): Promise<void> {
    const DamageRoll = (CONFIG as any).Dice.rolls.find((r: any) => r.name === 'DamageRoll');
    const roll = new DamageRoll(found.formula, actor.getRollData(), { damageType: found.damageType });
    await roll.evaluate();
    await (ChatMessage as any).create({
        author: (game as any).user.id,
        speaker: (ChatMessage as any).getSpeaker({ actor }),
        rolls: [roll],
        flags: { 'cosmere-rpg': { message: { type: 'action' } } },
    });
    // D'office, par la voie du système : carte « dégâts subis » avec son annulation
    await actor.applyDamage([{ amount: roll.total, type: found.damageType }]);
}

/** Fin du tour d'un combattant (le MJ actif seulement) : chaque effet Afflicted est résolu à part. */
export async function afflictedAtTurnEnd(combatant: any): Promise<void> {
    if (!applies()) return;
    const actor = combatant?.actor;
    if (!actor || !endsHere(combatant)) return;
    for (const effect of afflictedEffects(actor)) {
        const found = parseAfflictedDamage(effectText(effect));
        if (found) await damage(actor, found);
        else await reminder(combatant.name ?? actor.name, effect);
    }
}
