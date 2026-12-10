// Liste intégrée des actions qui déplacent leur auteur.
// Clé : sha256("cosmere-advanced-encounters/movement:" + item.system.id), en hexadécimal.
// Ni identifiant ni texte en clair : le contenu des actions est sous licence. Le contenu complet de la liste est
// ajouté par une autre tâche ; seule l'action de déplacement de base du système y est déjà.
import type { MovementEntries } from './engine';

export const BUILTIN_MOVEMENTS: Record<string, MovementEntries> = {
    // Action de déplacement de base du système : jusqu'à la vitesse du mode.
    a192d6c73cbae6e076a32e0bb33114a66ff8cdf346d9b36fe87316f5a5bba04c: { distance: { rate: 1 } },
};
