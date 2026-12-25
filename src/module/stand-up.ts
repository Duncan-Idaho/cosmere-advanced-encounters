// Se relever depuis le suivi : le bouton utilise l'action « Se relever » du socle, que le personnage porte. Ce qu'elle fait
// (état retiré, vitesse réduite jusqu'au prochain tour) est au socle ; elle est décomptée comme toute action gratuite.
import { conditionsApply } from '@module/conditions';
import { MODULE_ID } from '@module/constants';
import { ces } from '@module/enhanced-system';

const ACTION = 'ces-stand-up';
const RULE = 'action.use';
const USE_ITEM = 'cosmere-rpg.useItem';
const CARDS_MODULE = 'cosmere-advanced-cards';

/** `ready` : l'action est là et permise ; `missing` : le personnage est à terre, sans l'action. */
export type StandUpButton = 'ready' | 'missing';

const standUpAction = (actor: any): any => [...actor.items].find((item: any) => item.system.id === ACTION);

/** Le bouton de ce combattant, pour l'utilisateur de ce client ; `undefined` : pas de bouton. */
export function standUpButton(combatant: any): StandUpButton | undefined {
    const { actor } = combatant;
    if (!actor || !combatant.isOwner || !combatant.parent?.started || !conditionsApply()) return undefined;
    const action = standUpAction(actor);
    if (action) return ces().usable(actor, action).allowed ? 'ready' : undefined;
    return ces().states.has(actor, 'prone') && ces().data(actor).speed.walk.movement === 'normal' ? 'missing' : undefined;
}

/** Utilise l'action ; vrai si l'usage est allé au bout (un module a pu le refuser). */
async function use(actor: any, action: any): Promise<boolean> {
    let used = false;
    const hook = (Hooks.on as any)(USE_ITEM, (item: any) => {
        if (item.uuid === action.uuid) used = true;
    });
    try {
        await actor.useItem(action);
    } finally {
        (Hooks.off as any)(USE_ITEM, hook);
    }
    return used;
}

const pending = new Set<string>();

/** Le clic : vrai si l'action a été utilisée par cet appel. */
export async function standUp(combatant: any): Promise<boolean> {
    const { actor } = combatant;
    const button = standUpButton(combatant);
    // Deux clics avant le retrait de l'état n'utilisent l'action qu'une fois.
    if (!button || pending.has(actor.uuid)) return false;
    const warn = (key: string) => ui.notifications?.warn((game as any).i18n.format(`${MODULE_ID}.warning.${key}`, { actor: actor.name }));
    if (button === 'missing') {
        warn('noStandUpAction');
        return false;
    }
    // Prone porté par un objet : le socle ne le retire pas, l'action serait perdue.
    if (ces().states.get(actor, 'prone').instances.some(({ active, removable }) => active && !removable)) {
        warn('cannotStandUp');
        return false;
    }
    pending.add(actor.uuid);
    try {
        const action = standUpAction(actor);
        if (!(await use(actor, action))) return false;
        // Règle en manuel : le module de cartes en fait un bouton ; sans lui, rien ne la jouerait et ce clic est le geste.
        if (ces().rules.mode(RULE) === 'manual' && !(game as any).modules.get(CARDS_MODULE)?.active) {
            await ces().rules.run({ rule: RULE, actor: actor.uuid, data: { item: action.uuid, targets: [] } });
        }
        return true;
    } finally {
        pending.delete(actor.uuid);
    }
}
