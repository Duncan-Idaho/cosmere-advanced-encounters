// Chaînes d'actions : une action et celles qu'elle déclenche par le système (`use-item`).
// Le système passe aux options d'une action déclenchée un identifiant de chaîne (`_eti`), repris de celles de
// l'action précédente. La première n'en a pas : le module lui en pose un à son usage, ce qui relie toute la suite.
// Ce fichier ne dépend pas de Foundry à l'exécution (essais unitaires).
import { sha256Hex } from '../movement/sha256';

const PREFIX = 'cosmere-advanced-encounters/triggered-paid:';
/** Chaînes gardées : celles des usages récents. */
const KEPT = 200;

export class TriggerChain {
    private readonly recorded: Set<string>;
    /** Combattant choisi pour la première action, repris par les suivantes du même acteur. */
    combatant?: { actorId: string; chosen: Promise<any> };

    constructor(rootUuid: string, /** Les actions déclenchées gardent leur coût. */ readonly paid: boolean) {
        this.recorded = new Set([rootUuid]);
    }

    /** `false` : objet déjà inscrit dans cette chaîne (boucle). */
    record(uuid: string): boolean {
        if (this.recorded.has(uuid)) return false;
        this.recorded.add(uuid);
        return true;
    }
}

export class TriggerChains {
    private readonly chains = new Map<string, TriggerChain>();
    private count = 0;
    constructor(private readonly paidKeys: ReadonlySet<string>) {}

    /** Ouvre la chaîne de cette première action ; rend l'identifiant à poser dans ses options (`_eti`). */
    start(item: { uuid: string; system: { id?: string } }): string {
        const id = `cae-${Date.now().toString(36)}-${(this.count += 1)}`;
        const paid = !!item.system.id && this.paidKeys.has(sha256Hex(PREFIX + item.system.id));
        this.chains.set(id, new TriggerChain(item.uuid, paid));
        if (this.chains.size > KEPT) this.chains.delete(this.chains.keys().next().value!);
        return id;
    }

    get(id: string): TriggerChain | undefined {
        return this.chains.get(id);
    }
}
