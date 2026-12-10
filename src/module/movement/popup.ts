// Popup du montant variable : ouverte chez le client qui a utilisé l'action, le joueur répond en cases.
// Les globales de Foundry ne sont lues qu'à l'appel (essais unitaires).
import { MODULE_ID } from '../constants';
import type { MovementQuestion } from './engine';

const CLE = `${MODULE_ID}.prompts.movement`;
const PIEDS_PAR_CASE = 5;

function piedsParCase(question: MovementQuestion): number {
    const distance = question.ctx.combatant?.token?.parent?.grid?.distance;
    return typeof distance === 'number' && distance > 0 ? distance : PIEDS_PAR_CASE;
}

/** Montant en pieds ; `null` (aucun) : bouton « aucun », popup fermée, champ vide ou saisie invalide. */
export async function popupAsker(question: MovementQuestion): Promise<number | null> {
    const i18n = game.i18n!;
    const parCase = piedsParCase(question);
    const prerempli = question.feet === null ? '' : String(question.feet / parCase);
    const mode = i18n.localize(`${MODULE_ID}.movementType.${question.mode}`);
    const reponse: unknown = await foundry.applications.api.DialogV2.wait({
        window: { title: i18n.format(`${CLE}.title`, { item: question.ctx.item?.name ?? '' }) },
        content: `<div class="form-group">
            <label>${i18n.format(`${CLE}.distance`, { mode })}</label>
            <input type="number" name="squares" min="0" step="any" value="${prerempli}" autofocus>
            <p class="hint">${i18n.format(`${CLE}.hint`, { feet: String(parCase) })}</p>
        </div>`,
        buttons: [
            {
                action: 'add',
                label: `${CLE}.add`,
                default: true,
                // Un nombre, jamais `null` : DialogV2 remplacerait `null` par l'identifiant du bouton.
                callback: (_event: Event, button: HTMLButtonElement) =>
                    Number((button.form!.elements as unknown as { squares: HTMLInputElement }).squares.value),
            },
            { action: 'none', label: `${CLE}.none` },
        ],
        rejectClose: false,
    });
    if (typeof reponse !== 'number' || !Number.isFinite(reponse) || reponse <= 0) return null;
    return reponse * parCase;
}
