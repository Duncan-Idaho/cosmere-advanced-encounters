// Qui sélectionne quoi : règles sans Foundry (essais unitaires).

/** « Désactivé », « MJ seulement », « Tout le monde ». */
export type Audience = 'off' | 'gm' | 'all';

export interface Actions {
    select: boolean;
    pan: boolean;
}

const NOTHING: Actions = { select: false, pan: false };

const concerns = (audience: Audience, isGM: boolean) => audience === 'all' || (audience === 'gm' && isGM);

/** Clic sur une ligne du tracker. */
export function rowClickActions(click: {
    audience: Audience;
    isGM: boolean;
    /** Le jeton est contrôlable par l'utilisateur. */
    owned: boolean;
    visible: boolean;
    pan: boolean;
}): Actions {
    if (!concerns(click.audience, click.isGM)) return NOTHING;
    return { select: click.owned, pan: click.pan && (click.owned || click.visible) };
}

/** Début du tour d'un combattant, vu d'un poste. */
export function turnStartActions(turn: {
    audience: Audience;
    isGM: boolean;
    owned: boolean;
    hasPlayerOwner: boolean;
    pan: boolean;
}): Actions {
    if (!concerns(turn.audience, turn.isGM)) return NOTHING;
    // Le MJ laisse aux joueurs les acteurs qu'ils possèdent, PNJ confiés compris.
    const select = turn.isGM ? !turn.hasPlayerOwner : turn.owned;
    return { select, pan: select && turn.pan };
}
