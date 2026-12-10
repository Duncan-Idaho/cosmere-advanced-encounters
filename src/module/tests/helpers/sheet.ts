// Le geste du joueur : clic sur l'action dans la fiche, puis réponse aux dialogues du système.
// Aucun appel direct à `actor.useItem` : un essai qui saute les dialogues ne voit pas tout.

const DELAI_MS = 8000;

/** Dialogues rencontrés ; `movement` est la popup du module. */
export type DialogKind = 'consume' | 'roll' | 'movement';

export async function waitFor<T>(trouver: () => T | null | undefined | false, quoi: string, delai = DELAI_MS): Promise<T> {
    const fin = Date.now() + delai;
    for (;;) {
        const trouve = trouver();
        if (trouve) return trouve;
        if (Date.now() > fin) throw new Error(`Timeout: ${quoi}`);
        await new Promise((resolve) => setTimeout(resolve, 50));
    }
}

export function movementPopup(): HTMLElement | null {
    return document.querySelector<HTMLInputElement>('.application input[name="squares"]')?.closest<HTMLElement>('.application') ?? null;
}

function systemDialog(): { kind: DialogKind; element: HTMLElement; button: HTMLButtonElement } | null {
    const consume = document.querySelector<HTMLButtonElement>('[id$=".consume"] button[data-action="continue"]');
    if (consume) return { kind: 'consume', element: consume.closest<HTMLElement>('.application')!, button: consume };
    const roll = document.querySelector<HTMLButtonElement>('dialog.roll-configuration button[data-action="submit"]');
    if (roll) return { kind: 'roll', element: roll.closest<HTMLElement>('dialog')!, button: roll };
    return null;
}

/** Clic sur « utiliser » de l'objet, dans la fiche affichée de l'acteur. */
export async function clickUseOnSheet(actor: any, item: any): Promise<void> {
    await actor.sheet.render(true);
    const bouton = await waitFor(
        () => (actor.sheet.element as HTMLElement | undefined)?.querySelector<HTMLElement>(
            `li[data-item-id="${item.id}"] [data-action="use-item"]`,
        ),
        `use button of item ${item.id} on the sheet`,
    );
    bouton.click();
}

/**
 * Répond aux dialogues du système jusqu'à ce que `termine` soit vrai ou que la popup de déplacement s'ouvre.
 * Rend les dialogues rencontrés, dans l'ordre.
 */
export async function answerSystemDialogs(termine: () => boolean): Promise<DialogKind[]> {
    const vus: DialogKind[] = [];
    const repondus = new Set<HTMLElement>();
    await waitFor(() => {
        const dialogue = systemDialog();
        if (dialogue && !repondus.has(dialogue.element)) {
            repondus.add(dialogue.element);
            vus.push(dialogue.kind);
            dialogue.button.click();
            return false;
        }
        if (movementPopup()) {
            vus.push('movement');
            return true;
        }
        return !systemDialog() && termine();
    }, 'system dialogs');
    return vus;
}
