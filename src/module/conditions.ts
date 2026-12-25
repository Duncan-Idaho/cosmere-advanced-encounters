// Ce que les états changent au décompte des actions, lu dans la donnée que le socle publie sur le personnage. Aucune liste
// d'états ici : ce qu'un état fait est dit par le socle (`states.definitions`) et par ses effets.
import type { ActionsModifierData, Modifier } from '@src/declarations/cosmere-enhanced-system/types';
import { ces } from './enhanced-system';
import { getModuleSetting, SETTINGS } from './settings';

/** Le réglage du MJ : les états comptent-ils dans le décompte des actions et du déplacement ? */
export const conditionsApply = () => !!getModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS);

/** Ce qu'un état fait aux actions, d'après sa définition. */
export const definedActions = (status: string | undefined): ActionsModifierData[] =>
    (ces().states.definitions as Record<string, { changes: { actions?: ActionsModifierData[] } }>)[status ?? '']?.changes.actions ?? [];

/**
 * Le modificateur qui explique une valeur : celui dont l'état fait cela d'après sa définition, sinon un effet sans état
 * reconnu (écrit à la main).
 */
export function causeOf(modifiers: Modifier[], does: (data: ActionsModifierData) => boolean): Modifier | undefined {
    return modifiers.find(({ source }) => definedActions(source.status).some(does)) ?? modifiers.find(({ source }) => !source.status) ?? modifiers[0];
}

/** Le nom de l'état en cause, sinon celui de l'effet : affiché dans le tracker et dans les avertissements. */
export function causeName(cause: Modifier | undefined): string {
    const { status, label } = cause?.source ?? {};
    const condition = status && (CONFIG.statusEffects as { id: string; name?: string }[]).find(({ id }) => id === status);
    return condition && condition.name ? game.i18n!.localize(condition.name) : (label ?? '');
}

export interface Loss {
    count: number;
    /** Ce qui la cause. */
    name: string;
}

/** Actions et réactions que les états prennent à ce personnage ; aucune si le réglage est désactivé. */
export function losses(actor: any): { actions: Loss; reactions: Loss } {
    if (!actor || !conditionsApply()) return { actions: { count: 0, name: '' }, reactions: { count: 0, name: '' } };
    const { actionsLost, reactionsLost, modifiers } = ces().data(actor).actions;
    const loss = (count: number, field: 'actionsLost' | 'reactionsLost'): Loss => ({
        count,
        name: count ? causeName(causeOf(modifiers, (data) => data[field] === count)) : '',
    });
    return { actions: loss(actionsLost, 'actionsLost'), reactions: loss(reactionsLost, 'reactionsLost') };
}
