// Copie de src/api/types.ts de Cosmere Enhanced System, tag v1.1.0 (Duncan-Idaho/cosmere-enhanced-system) : types seulement.
// À recopier quand la version minimale exigée change ; ne pas modifier ici.
// API publique et format des données du socle, validés par l'humain (issue #3). Le document qui l'explique, avec les
// exemples d'usage et les résultats des essais : docs/api.md.
//
// Tout ce qui sort par une annonce ou se range dans un drapeau est sérialisable (identifiants et UUID, jamais un
// document) : un module de cartes peut le garder dans un message et s'en resservir après un rechargement.

/** Identifiant du module : portée des drapeaux, préfixe des hooks, clé de `game.modules`. */
export type ModuleId = 'cosmere-enhanced-system';

/** Un document désigné par son UUID, ou le document lui-même. */
export type Ref = string | { readonly uuid: string };

// ---------------------------------------------------------------------------------------------------------------------
// États
// ---------------------------------------------------------------------------------------------------------------------

/** Les 22 états du système (`CONFIG.COSMERE.statuses`, 3.1.2). */
export type SystemStatusId =
  | 'afflicted'
  | 'blind'
  | 'burrowing'
  | 'dead'
  | 'depleted'
  | 'determined'
  | 'diminished'
  | 'disoriented'
  | 'empowered'
  | 'enhanced'
  | 'exhausted'
  | 'flying'
  | 'focused'
  | 'hidden'
  | 'immobilized'
  | 'invisible'
  | 'prone'
  | 'restrained'
  | 'slowed'
  | 'stunned'
  | 'surprised'
  | 'unconscious';

/** Les états que le socle connaît : ceux du système, et Braced qu'il ajoute. */
export type StatusId = SystemStatusId | 'braced';

/** La valeur d'un état qui en a une. Les autres états n'en ont pas (`null`). */
export interface StateValues {
  /** Dégâts en fin de tour. `damageType` est la clé du système (`vital`, `energy`…). */
  afflicted: { formula: string; damageType: string };
  /** Bonus à un attribut (`str`, `spd`…). `amount` est positif. */
  enhanced: { attribute: string; amount: number };
  /** Malus à un attribut. `amount` est positif. */
  diminished: { attribute: string; amount: number };
  /** Le pouvoir épuisé : texte libre. */
  depleted: { power: string };
}

export type StateValue<S extends StatusId = StatusId> = S extends keyof StateValues
  ? StateValues[S]
  : null;

/**
 * Les événements qui finissent un effet. Les six premiers sont ceux de Foundry 14 ; les autres sont ajoutés par le
 * socle (`CONFIG.ActiveEffect.expiryEvents` en V14).
 */
export type ExpiryEvent =
  | 'combatStart'
  | 'combatEnd'
  | 'roundStart'
  | 'roundEnd'
  | 'turnStart'
  | 'turnEnd'
  /** Tout repos, court ou long. */
  | 'cosmere-enhanced-system.rest'
  | 'cosmere-enhanced-system.longRest'
  /** Le porteur se déplace ou attaque (Braced). */
  | 'cosmere-enhanced-system.moveOrAttack'
  /** Le MJ met fin à la scène (`scene.end`). */
  | 'cosmere-enhanced-system.sceneEnd';

/**
 * La durée d'un état, au format de l'effet de Foundry 14 (`duration`). En V14 ce sont les champs natifs de l'effet ;
 * en V13, les mêmes données dans les drapeaux `duration` et `start` de l'effet, que le socle applique lui-même.
 * Sans `value` ni `expiry` : aucune fin automatique.
 */
export interface StateDuration {
  /** Nombre d'unités ; `null` : jusqu'à l'événement `expiry`, sans compter. */
  value: number | null;
  units: 'rounds' | 'turns' | 'seconds' | 'minutes' | 'hours' | 'days' | 'months' | 'years';
  /** L'événement qui finit l'état, une fois la durée atteinte. */
  expiry: ExpiryEvent | null;
}

/** Le moment de la pose, au format de Foundry 14 (`start`) : d'où la durée se compte. */
export interface StateStart {
  combat: string | null;
  /**
   * Le combattant dont le tour compte pour `turnStart` et `turnEnd` : le porteur, ou celui qui a posé l'état pour une
   * fin « à la fin de son prochain tour ».
   */
  combatant: string | null;
  round: number | null;
  turn: number | null;
  /** Temps du monde, en secondes. */
  time: number | null;
}

/** D'où vient quelque chose : de quoi l'afficher tel quel, et de quoi retrouver le document. */
export interface Source {
  /** UUID de l'effet, de l'objet ou de l'acteur ; `null` pour une règle sans document. */
  uuid: string | null;
  /** Libellé déjà traduit. */
  label: string;
  /** L'état en cause, s'il y en a un. */
  status?: StatusId;
}

/** Un état porté par un effet. Un personnage peut avoir plusieurs instances du même état. */
export interface StateInstance<S extends StatusId = StatusId> {
  status: S;
  /** UUID de l'effet qui porte l'état. */
  effect: string;
  /** Nom de l'effet, tel que Foundry l'affiche (`Afflicted [1d4 vital]`). */
  label: string;
  /** Qui porte l'effet : le personnage lui-même, ou un de ses objets (blessure, armure…). */
  carrier: { type: 'actor' | 'item'; uuid: string; name: string };
  /** La source de l'état (champ natif `origin` de l'effet) : l'action, le talent ou l'acteur qui l'a posé. */
  origin: { uuid: string; name: string } | null;
  /** Niveau (`system.stacks`, Exhausted) ; 1 pour les autres états. */
  level: number;
  value: StateValue<S>;
  duration: StateDuration;
  start: StateStart;
  /** Faux quand l'effet est désactivé : l'état est là, mais n'agit pas. */
  active: boolean;
  /** Faux quand un objet le porte : le socle ne supprime jamais l'effet d'un objet. */
  removable: boolean;
}

/** L'état d'un personnage pour un identifiant : toutes ses instances, quelle que soit leur source. */
export interface StateSummary<S extends StatusId = StatusId> {
  status: S;
  /** Au moins une instance active. */
  active: boolean;
  /** Somme des niveaux des instances actives. */
  level: number;
  instances: StateInstance<S>[];
}

/** Pourquoi un état change. Voyage avec l'écriture et se retrouve dans l'annonce, chez tous les clients. */
export interface Reason {
  /**
   * La règle du socle, `manual` (fiche, palette, macro, API sans raison), `scene.end` (le MJ met fin à la scène) ou
   * l'identifiant d'un autre module.
   */
  rule: RuleId | 'manual' | 'scene.end' | (string & {});
  /** Phrase déjà traduite, affichable telle quelle. */
  label?: string;
  /** L'objet (action, talent, blessure) à l'origine. */
  item?: string;
  /** Le message de chat à l'origine. */
  message?: string;
}

export interface ApplyStateOptions<S extends StatusId = StatusId> {
  /** Requise pour Afflicted, Enhanced, Diminished et Depleted. */
  value?: StateValue<S>;
  /** Niveaux à ajouter (Exhausted) ; 1 par défaut. */
  levels?: number;
  /** La source : UUID de l'action, du talent ou de l'acteur. */
  origin?: string;
  duration?: Partial<StateDuration>;
  /** Par défaut : la rencontre, le round et le tour en cours, et le combattant du porteur. */
  start?: Partial<StateStart>;
  reason?: Reason;
}

export interface RemoveStateOptions {
  /** Niveaux à retirer (Exhausted) ; par défaut, tout l'état. */
  levels?: number;
  reason?: Reason;
}

/** Pourquoi une écriture n'a pas eu lieu. */
export type Refusal =
  /** Le personnage est immunisé. */
  | 'immune'
  /** Rien à retirer. */
  | 'absent'
  /** L'état est porté par un objet : le socle ne le retire pas. */
  | 'item'
  /** Ni propriétaire, ni MJ actif pour le faire à sa place. */
  | 'noGM'
  /** Valeur absente ou invalide. */
  | 'invalid';

export type StateResult = { ok: true; change: StateChange } | { ok: false; refused: Refusal };

/** De quoi annuler un changement simple : remettre un état retiré, rendre un niveau. */
export interface UndoToken {
  type: 'restoreState';
  actor: string;
  /** Les données de l'effet retiré, ou son niveau d'avant. */
  effect: Record<string, unknown>;
}

/**
 * Annonce `cosmere-enhanced-system.stateChange`, chez tous les clients, quelle que soit la voie du changement (fiche,
 * palette du jeton, macro, API, objet ajouté ou retiré).
 */
export interface StateChange<S extends StatusId = StatusId> {
  actor: string;
  status: S;
  change: 'applied' | 'removed' | 'level' | 'value' | 'suspended' | 'resumed';
  before: StateInstance<S> | null;
  after: StateInstance<S> | null;
  /** Le personnage avait-il, a-t-il l'état, toutes instances confondues. */
  wasActive: boolean;
  isActive: boolean;
  reason: Reason;
  /** L'utilisateur qui a fait l'écriture. */
  user: string;
  /** Présent seulement quand l'annulation est simple. */
  undo: UndoToken | null;
}

/**
 * Ce qu'un effet peut dire au socle, par ses changements : la clé est `flags.cosmere-enhanced-system.<nom>`, le mode
 * « Ajouter », la valeur du JSON. Visible et modifiable dans l'éditeur d'effets de Foundry.
 */
export interface EffectContributions {
  /** Ce qui joue sur les jets du porteur. */
  rolls: RollModifierData;
  /** Ce qu'il donne à qui l'attaque. */
  grants: RollModifierData;
  /** Ce qui change ses coûts. */
  costs: CostModifierData;
  /** Ce qui change sa vitesse. */
  speed: SpeedModifierData;
  /** Ce qui change ses actions. */
  actions: ActionsModifierData;
}

/** Les changements d'un effet qui parlent au socle, une fois lus. */
export type Contributions = { [K in keyof EffectContributions]?: EffectContributions[K][] };

export interface SpeedModifierData {
  /**
   * `half` : vitesse divisée par deux, une seule fois même à plusieurs. `fixedOnly` : vitesse nulle, une distance fixe
   * reste permise. `none` : aucun déplacement.
   */
  kind: 'half' | 'fixedOnly' | 'none';
  /** Les modes touchés ; absent : tous. */
  modes?: MovementMode[];
}

export interface ActionsModifierData {
  /** Actions en moins au début du tour. */
  actionsLost?: number;
  reactionsLost?: number;
  /** Faux : pas de tour rapide. */
  fastTurn?: false;
  /** Seules ces actions restent permises (empreintes du catalogue). */
  only?: string[];
}

/**
 * La définition d'un état : ce que le socle écrit dans l'effet quand l'état est posé. Le socle complète ainsi les
 * conditions du système (`CONFIG.statusEffects`) : un état posé par la fiche, la palette du jeton, une macro ou l'API
 * porte les mêmes changements, que l'on voit et que l'on peut modifier sur cet effet.
 */
export interface StateDefinition {
  status: StatusId;
  /** A une valeur (`StateValues`). */
  valued: boolean;
  /** A des niveaux. */
  stackable: boolean;
  /** Les changements écrits dans l'effet. */
  changes: Contributions;
  /** Durée par défaut d'un état posé sans durée. */
  duration?: Partial<StateDuration>;
  /** Numéro de cette définition : il change quand la règle est corrigée. */
  version: number;
}

export interface StatesApi {
  /** Les définitions courantes : ce que chaque état écrit dans son effet. */
  readonly definitions: Readonly<Record<StatusId, StateDefinition>>;
  /** Les états présents sur le personnage. */
  list(actor: Ref): StateSummary[];
  get<S extends StatusId>(actor: Ref, status: S): StateSummary<S>;
  has(actor: Ref, status: StatusId): boolean;
  /** Pose un état, ou ajoute des niveaux. Sans droit sur le personnage, le MJ actif le fait. */
  apply<S extends StatusId>(
    actor: Ref,
    status: S,
    options?: ApplyStateOptions<S>,
  ): Promise<StateResult>;
  /** Retire un état (toutes ses instances retirables) ou une instance (UUID de l'effet). */
  remove(actor: Ref, target: StatusId | string, options?: RemoveStateOptions): Promise<StateResult>;
  /** Annule : remet l'état retiré, rend le niveau. Sans effet si l'état est déjà revenu. */
  restore(undo: UndoToken): Promise<StateResult>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Questions : valeurs calculées, jamais enregistrées
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Un modificateur : ce qui change une valeur calculée, d'où ça vient, et un texte pour le dire. Le même mot partout :
 * vitesse, actions, jets et coûts ont chacun leur liste `modifiers`.
 */
export interface Modifier {
  source: Source;
  /** Ce que cette source change, en clair et déjà traduit (« vitesse divisée par deux »). */
  label: string;
}

export type MovementMode = 'walk' | 'swim' | 'fly';

export interface SpeedAnswer {
  /** Vitesse nette, en pieds. */
  value: number;
  /** Vitesse calculée par le système, bonus d'effets compris, avant ce que les états en font. */
  system: number;
  /**
   * `fixedOnly` : la vitesse est nulle mais une distance fixe reste permise (Restrained) ; `none` : aucun déplacement
   * (Immobilized, Unconscious).
   */
  movement: 'normal' | 'fixedOnly' | 'none';
  modifiers: Modifier[];
}

export interface ActionsAnswer {
  /** Actions en moins au début du tour (Stunned : 2, Surprised : 1). */
  actionsLost: number;
  /** Réactions en moins. */
  reactionsLost: number;
  /** Faux : le tour rapide est interdit (Surprised, Unconscious). */
  fastTurn: boolean;
  /** Seules ces actions restent permises (empreintes) ; `null` : aucune interdiction. */
  only: string[] | null;
  modifiers: Modifier[];
}

export interface UsableAnswer {
  allowed: boolean;
  /** Ce qui l'interdit. */
  by: Modifier | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Jets et coûts : donnée publiée sur le personnage
// ---------------------------------------------------------------------------------------------------------------------

/** À quels jets une entrée s'applique. Sans aucun champ : à tous les tests. */
export interface RollScope {
  /** Compétences (`ath`, `prc`…). */
  skills?: string[];
  /** Attributs (`str`…) : tout test qui s'en sert. */
  attributes?: string[];
  /** Seulement les attaques (`true`), de mêlée ou à distance. */
  attack?: true | 'melee' | 'ranged';
  /** Seulement ces actions (`system.id`). */
  items?: string[];
  /** Pour `grants` : l'attaquant doit être à portée de mêlée de la cible. */
  reach?: true;
}

/**
 * Ce qu'un auteur écrit : la valeur d'un changement d'effet dont la clé est
 * `flags.cosmere-enhanced-system.rolls` ou `.grants`, mode « Ajouter », en JSON.
 */
export interface RollModifierData extends RollScope {
  kind:
    | 'advantage'
    | 'disadvantage'
    /** Ajouté au résultat. */
    | 'bonus'
    /** Retiré du résultat, qui ne descend pas sous 0. */
    | 'penalty'
    /** Nouveau seuil d'opportunité sur le d20 ; le plus bas l'emporte. */
    | 'opportunity'
    /** Nouveau seuil de complication ; le plus haut l'emporte. */
    | 'complication'
    /** Rien de chiffré : un rappel à afficher. */
    | 'note';
  /** Montant d'un bonus ou d'une pénalité, seuil d'une opportunité ou d'une complication. */
  value?: number;
  /** Le montant est multiplié par le niveau de l'effet (Exhausted). */
  perLevel?: true;
  /** Le dé visé ; `d20` par défaut. */
  die?: 'd20' | 'plot' | 'damage';
  /** Texte libre, pour `note` ou pour préciser. */
  text?: string;
}

/** Une entrée publiée : ce que l'auteur a écrit, plus d'où elle vient. */
export interface RollModifier extends RollModifierData {
  /** Stable d'une préparation à l'autre : `state:restrained`, `stance:flamestance`, `effect:<uuid>:<n>`. */
  id: string;
  source: Source;
  /** Affichable tel quel. */
  label: string;
}

export interface CostModifierData {
  /** Ressource (`foc`, `inv`) ou coût en actions (`act`). */
  resource: string;
  /** Ajouté au coût ; le coût ne descend pas sous 0. */
  delta: number;
  /** Seulement ces actions (`system.id`) ; absent : toutes. */
  items?: string[];
  /** Appliqué après les autres (Focused). */
  last?: true;
}

export interface CostModifier extends CostModifierData {
  id: string;
  source: Source;
  label: string;
}

/**
 * La donnée calculée du personnage, à `actor.flags['cosmere-enhanced-system']`, en mémoire seulement : refaite à chaque
 * préparation de l'acteur, chez chaque client, jamais enregistrée.
 */
export interface ActorData {
  /** Ce qui joue par défaut sur ses propres jets. */
  rolls: RollModifier[];
  /** Ce qu'il donne à qui l'attaque (cible Prone, Braced). */
  grants: RollModifier[];
  /** Ce qui change ses coûts. */
  costs: CostModifier[];
  /** Vitesse nette par mode de déplacement. */
  speed: Record<MovementMode, SpeedAnswer>;
  /** Ce que ses états changent à ses actions. */
  actions: ActionsAnswer;
}

export interface RollContext {
  actor: Ref;
  /** Compétence du test. */
  skill?: string | null;
  /** Attribut du test, s'il diffère de celui de la compétence. */
  attribute?: string | null;
  /** L'action ou l'arme. */
  item?: Ref | null;
  /** Les jetons visés ; par défaut, aucun. */
  targets?: Ref[];
  /** Le jeton de qui lance ; par défaut, son premier jeton actif. */
  token?: Ref | null;
}

/** Ce que devient une entrée dans un jet précis. */
export type ModifierOutcome =
  /** Compte dans le résultat. */
  | 'applied'
  /** Annulée par une entrée de sens contraire (un avantage contre un désavantage). */
  | 'cancelled'
  /** Avantage ou désavantage en trop pour le d20 : au joueur de le placer sur un autre dé. */
  | 'spare'
  /** Une partie des cibles seulement la donne : à montrer, pas à appliquer. */
  | 'partial'
  /** Rappel sans effet chiffré. */
  | 'note';

export interface ResolvedRoll {
  /** Le résultat net, une fois les entrées combinées. */
  d20: 'advantage' | 'disadvantage' | 'none';
  plot: 'advantage' | 'disadvantage' | 'none';
  bonus: number;
  /** Retirée du résultat, qui ne descend pas sous 0. */
  penalty: number;
  /** Seuils retenus, ou `null` : ceux du jet. */
  opportunity: number | null;
  complication: number | null;
  /** L'explication : chaque entrée, d'où elle vient et ce qu'elle est devenue. */
  modifiers: (RollModifier & {
    outcome: ModifierOutcome;
    /** La cible qui donne l'entrée ; absent pour celles de qui lance. */
    target?: string;
  })[];
}

export interface RollsApi {
  /**
   * Ce qui s'applique à un jet précis : filtre par compétence et par action, joint les cibles et leur portée, combine
   * avantages et désavantages. Rend le résultat net et son explication.
   */
  resolve(context: RollContext): ResolvedRoll;
  /** Les changements de coût d'une action pour ce personnage, dans l'ordre d'application. */
  costs(actor: Ref, item: Ref): CostModifier[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Tours
// ---------------------------------------------------------------------------------------------------------------------

export type TurnStep =
  'combatStart' | 'roundStart' | 'turnStart' | 'turnEnd' | 'roundEnd' | 'combatEnd';

export interface TurnEvent {
  step: TurnStep;
  combat: string;
  round: number;
  /** Absent pour les étapes de round et de rencontre. */
  combatant: string | null;
  actor: string | null;
  token: string | null;
  /** Le tour joué. Un boss a deux tours par round : un `fast`, un `slow`. */
  speed: 'fast' | 'slow' | null;
  boss: boolean;
}

/** Appelé dans la file du MJ actif ; l'étape suivante attend la fin de la promesse rendue. */
export type TurnHandler = (event: TurnEvent) => void | Promise<void>;

export interface TurnsApi {
  /**
   * Inscrit un travail dans une étape, après les règles du socle, dans l'ordre d'inscription. Rend de quoi le retirer.
   * Ne tourne que chez le MJ actif.
   */
  on(step: TurnStep, id: string, handler: TurnHandler): () => void;
  /** Résolue quand tout ce qui est en file pour cette rencontre est réglé. */
  settled(combat?: Ref): Promise<void>;
  /**
   * Pour un module qui mène les tours à sa façon : signale une étape que le socle ne peut pas voir. Sans droit, le MJ
   * actif la reçoit. Une étape déjà vue (même rencontre, round, combattant, tour) est ignorée.
   */
  signal(event: Omit<TurnEvent, 'actor' | 'token' | 'boss'>): Promise<void>;
  /** Le tour en cours, ou `null` entre deux tours. */
  current(combat?: Ref): TurnEvent | null;
}

// ---------------------------------------------------------------------------------------------------------------------
// Règles : manuel ou auto, annonces
// ---------------------------------------------------------------------------------------------------------------------

/** Les règles du premier jalon. Chacune est en manuel ou en auto. */
export type RuleId =
  /** La vitesse nette remplace, en mémoire, la vitesse du système (Slowed, Prone, Restrained, Immobilized…). */
  | 'speed.net'
  /** Fin de Surprised à la fin du tour. */
  | 'surprised.turnEnd'
  /** Dégâts d'Afflicted à la fin du tour. */
  | 'afflicted.turnEnd'
  /** Investiture au maximum pour un Empowered, au début de la rencontre et de chacun de ses tours. */
  | 'empowered.refill'
  /** Fin d'Empowered au repos. */
  | 'empowered.rest'
  /** Un niveau d'Exhausted en moins au repos long. */
  | 'exhausted.longRest'
  /** Vision limitée d'un Disoriented. */
  | 'disoriented.vision'
  /** Santé à 0 : Unconscious et Prone. */
  | 'health.zero'
  /** Retour au-dessus de 0 : reprendre conscience. */
  | 'health.recover'
  /** L'état que porte une blessure. */
  | 'injury.state'
  /** Retour à la vie. */
  | 'life.return'
  /** Ce qu'une action dit faire à son usage : effets posés, conditions retirées (Se relever, Brace, catalogue). */
  | 'action.use'
  /** Fins de Braced : déplacement, attaque, fin de la rencontre. */
  | 'braced.end'
  /** Fin de la posture avec la rencontre. */
  | 'stance.combatEnd';

export type RuleMode = 'manual' | 'auto';

/** Le réglage du monde `automation` : un choix général, puis chaque règle. */
export interface AutomationSetting {
  default: RuleMode;
  rules: Partial<Record<RuleId, RuleMode>>;
}

/** De quoi appliquer une règle plus tard, par un clic : sérialisable. */
export interface RuleRequest {
  rule: RuleId;
  actor: string;
  combat?: string;
  combatant?: string;
  /** Ce que la règle a relevé au moment du déclenchement (effet visé, blessure, tour). */
  data: Record<string, unknown>;
}

/**
 * Annonce `cosmere-enhanced-system.rule`, chez un seul client : celui qui joue la règle (docs/api.md, § 6).
 * `due` : une règle en manuel attend son déclenchement (`rules.run(request)`). `done` : la règle a agi.
 */
export interface RuleEvent {
  rule: RuleId;
  phase: 'due' | 'done';
  mode: RuleMode;
  request: RuleRequest;
  /** Phrase déjà traduite : ce qui arrive, ou ce qui a été fait. */
  label: string;
  /** `done` : les changements d'état faits. */
  changes: StateChange[];
  /** `done` : les messages du système produits (dégâts, jets). */
  messages: string[];
  /** `done` : présent seulement quand l'annulation est simple. */
  undo: UndoToken[];
}

export interface RulesApi {
  readonly ids: readonly RuleId[];
  mode(rule: RuleId): RuleMode;
  /** Applique une règle : le geste « à la main » du mode manuel. Sans droit, le MJ actif le fait. */
  run(request: RuleRequest): Promise<RuleEvent | null>;
}

// ---------------------------------------------------------------------------------------------------------------------
// Catalogue, postures, positions
// ---------------------------------------------------------------------------------------------------------------------

/** Un effet posé à l'usage d'une action : sur qui, et quand. */
export interface EffectApplication {
  target: 'self' | 'targets';
  /** `hit` : seulement les cibles touchées. */
  on: 'use' | 'hit';
  /** `origin` : la durée se compte sur les tours de qui utilise l'action. */
  turnOf?: 'self' | 'origin';
}

/**
 * Un effet décrit en données, pour le contenu où le socle ne peut pas le ranger dans l'objet (système, livres). Dans
 * un objet que l'on peut modifier, c'est un vrai effet rangé dans l'objet, non transféré, avec le drapeau `apply`.
 */
export interface EffectTemplate extends EffectApplication {
  /** L'état posé ; absent : un effet sans état. */
  status?: StatusId;
  value?: StateValue;
  /** Nom de l'effet, s'il n'a pas d'état. */
  name?: string;
  duration?: Partial<StateDuration>;
  /** En plus de ceux de la définition de l'état. */
  changes?: Contributions;
}

/**
 * Ce que fait une action ou un talent, en données. Dans la liste intégrée et le catalogue des modules ; ou sur l'objet
 * (drapeau `action`, les effets posés étant alors rangés dans l'objet), qui l'emporte.
 */
export interface ActionRule {
  /** Empreintes du texte, pour choisir entre des objets de même identifiant ; sans correspondance, la première entrée. */
  texts?: string[];
  /** Ce qu'il faut pour l'utiliser ; sinon l'usage est refusé, avec un avertissement. */
  requires?: { has?: StatusId[]; lacks?: StatusId[]; skillRank?: { skill: string; min: number } };
  /** Les états retirés à l'usage. */
  removes?: { status: StatusId; from: 'self' | 'targets' }[];
  /** Les effets posés à l'usage (contenu que l'on ne peut pas modifier). */
  applies?: EffectTemplate[];
  movement?: {
    distance: { feet: number } | { rate: 1 | 0.5 | 0.25 };
    mode?: MovementMode;
    /** Demander la distance au joueur. */
    ask?: boolean;
  };
  /** Le coût réel, quand celui de l'objet ne le dit pas. */
  cost?: { type: 'act' | 'rea' | 'fre' | 'spe'; value?: number };
}

export interface CatalogApi {
  /** Ajoute ou remplace les entrées d'un module, par `system.id` en clair. */
  register(module: string, entries: Record<string, ActionRule | ActionRule[]>): void;
  /**
   * Ce que fait un objet : ce qui est écrit sur lui d'abord (drapeau `action` et effets rangés dedans), puis le
   * catalogue des modules, puis la liste intégrée (par empreinte), puis le repli sur le texte.
   */
  find(item: Ref): (ActionRule & { from: 'item' | 'module' | 'builtin' | 'text' }) | null;
  /** L'empreinte d'un identifiant : SHA-256 de `cosmere-enhanced-system/catalog:<system.id>`, en hexadécimal. */
  fingerprint(systemId: string): string;
}

export interface PositionsApi {
  /** Distance en pieds entre deux jetons, de bord à bord, la plus grande des trois dimensions. */
  distance(a: Ref, b: Ref): number;
  /** L'allonge d'un personnage avec cette arme ou cette action, en pieds. */
  reach(actor: Ref, item?: Ref | null): number;
  /** Les jetons ennemis à cette distance au plus (5 pieds par défaut). */
  enemiesWithin(token: Ref, feet?: number): string[];
  /** Les jetons alliés à cette distance au plus. */
  alliesWithin(token: Ref, feet?: number): string[];
}

// ---------------------------------------------------------------------------------------------------------------------
// Fin de scène
// ---------------------------------------------------------------------------------------------------------------------

export interface SceneApi {
  /**
   * Geste du MJ : lève Empowered et fait finir les effets dont la durée nomme
   * `cosmere-enhanced-system.sceneEnd`, chez ces personnages (acteurs ou jetons). Sans cibles : les jetons de la scène
   * active et les personnages des joueurs, même sans jeton. L'effet d'un objet n'est jamais touché. Rend les changements
   * d'état annoncés ; `null` chez un joueur : rien n'est fait.
   */
  end(targets?: Ref[]): Promise<StateChange[] | null>;
}

// ---------------------------------------------------------------------------------------------------------------------
// L'API
// ---------------------------------------------------------------------------------------------------------------------

/** `game.modules.get('cosmere-enhanced-system').api`, disponible dès le hook `init` du socle. */
export interface CosmereEnhancedSystemApi {
  /** Version du module (SemVer) : un changement incompatible de cette API change le premier nombre. */
  readonly version: string;
  readonly states: StatesApi;
  readonly rolls: RollsApi;
  readonly turns: TurnsApi;
  readonly rules: RulesApi;
  readonly catalog: CatalogApi;
  readonly positions: PositionsApi;
  readonly scene: SceneApi;
  /** La donnée calculée d'un personnage : la même que `actor.flags['cosmere-enhanced-system']`. */
  data(actor: Ref): ActorData;
  /** Peut-il utiliser cette action ? */
  usable(actor: Ref, item: Ref): UsableAnswer;
  /** La posture en cours (`system.id` du talent), ou `null`. */
  stance(actor: Ref): string | null;
}

/** La scène est finie : ses états sont levés. */
export interface SceneEndEvent {
  /** UUID des personnages visés. */
  actors: string[];
  changes: StateChange[];
}

/** Les annonces, par `Hooks.on`. */
export interface Announcements {
  /** À la fin de l'`init` du socle : le moment d'inscrire catalogue et travaux de tour. */
  'cosmere-enhanced-system.init': (api: CosmereEnhancedSystemApi) => void;
  /** Chez tous les clients. */
  'cosmere-enhanced-system.stateChange': (change: StateChange) => void;
  /** Chez le MJ actif. */
  'cosmere-enhanced-system.rule': (event: RuleEvent) => void;
  /** Chez le MJ actif, une fois l'étape entièrement réglée (règles du socle et travaux inscrits). */
  'cosmere-enhanced-system.turn': (event: TurnEvent) => void;
  /** Chez le MJ qui met fin à la scène, même quand aucun état n'est levé. */
  'cosmere-enhanced-system.sceneEnd': (event: SceneEndEvent) => void;
}

/** Les drapeaux du socle (portée `cosmere-enhanced-system`), publics au même titre que l'API. */
export interface EffectFlags {
  /** Valeur d'Afflicted ou de Depleted. Celle d'Enhanced et de Diminished se lit dans les changements de l'effet. */
  value?: StateValues['afflicted'] | StateValues['depleted'];
  /** V13 seulement : la durée et le moment de la pose, au format des champs natifs de Foundry 14. */
  duration?: StateDuration;
  start?: StateStart;
  /** La règle qui a posé l'effet. */
  rule?: RuleId;
  /**
   * Le numéro de la définition d'état écrite dans cet effet. Absent (effet écrit à la main, ou d'avant le socle) : la
   * définition courante s'applique. Présent : les changements de l'effet font foi, même modifiés.
   */
  definition?: number;
  /** Sur un effet rangé dans un objet, non transféré : à poser à l'usage de l'objet. */
  apply?: EffectApplication;
}

/** Les drapeaux du socle sur un objet. */
export interface ItemFlags {
  /** Ce que fait l'objet à son usage ; l'emporte sur le catalogue et la liste intégrée. */
  action?: Omit<ActionRule, 'texts' | 'applies'>;
}
