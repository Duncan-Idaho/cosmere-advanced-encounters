// Empreintes qui désignent une action du contenu sans en écrire l'identifiant : des clés d'essai, sans lien avec celles
// du socle.
import { sha256Hex } from '../../src/module/movement/sha256';

export const actionKey = (systemId: string) => sha256Hex(`cosmere-advanced-encounters/movement:${systemId}`);
