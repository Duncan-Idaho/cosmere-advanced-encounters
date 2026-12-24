# Cosmere Advanced Encounters (fork)

## About this module

A personal module, shared publicly in case it helps someone else. It is written with AI assistance and developed separately: it is not affiliated with The Metalworks or with any community module, and it does not aim to replace any of them. No contributions or requests are sent to those projects.

> **This is a fork** of [posadist-revolution/cosmere-advanced-encounters](https://github.com/posadist-revolution/cosmere-advanced-encounters) (MIT).
> It keeps the same module id, so it installs **in place of** the original and keeps your combats' data.
> All credit for the module goes to its original author; this fork only aims to fix the movement that actions add
> to a combatant.
>
> - Requires the **Cosmere RPG system 3** (verified on 3.1.2). Worlds still on system 2.x should keep the original.
> - Runs on Foundry 13 and 14. On Foundry 14 it was tested with a Cosmere system ported to that version (3.2.0.1, not an
>   upstream release), without the rules modules.
> - Install: uninstall the original module, then install with the manifest
>   `https://github.com/Duncan-Idaho/cosmere-advanced-encounters/releases/latest/download/module.json`.
>   Going back: uninstall the fork and install the original from Foundry's package browser.
> - Written with the help of an AI assistant (Claude), reviewed and tested by a human.
> - Unofficial, non-commercial fan content. It contains no rules text: the built-in list of actions that move their
>   user is keyed by a SHA-256 hash of each action's id. Anyone who owns the content can recompute those hashes; the
>   hash keeps action names out of this repository, it does not hide them from content owners.
> - Issues about this fork go [here](https://github.com/Duncan-Idaho/cosmere-advanced-encounters/issues), not upstream.
>
> ### Selecting tokens from the combat tracker
>
> Clicking a combatant's row selects its token and centers the camera (a token you do not own is only centered on,
> when visible), and the token is selected when its turn starts: the GM gets the combatants no player owns, players
> get theirs. A double-click still opens the sheet. World settings choose who gets each of these (by default: the GM
> only), camera centering, and whether a double-click also selects. The system's “End turn” starts nobody's turn, so it
> selects nothing.
>
> ### Movement added by an action
>
> An action adds movement to its combatant's budget only if it is listed: by a module through the API below, or in
> the fork's built-in list. Action descriptions are no longer parsed; an unlisted action adds nothing (it still counts
> as a used action).
>
> Other modules declare their own actions by `item.system.id` once the hook fires (at `ready`):
>
> ```js
> Hooks.once('cosmere-advanced-encounters.registerMovement', (api) => {
>     api.registerMovement('my-dash', { distance: { rate: 1 } });            // the mode's full speed
>     api.registerMovement('my-step', { distance: { feet: 5 }, mode: 'walk' });
>     api.registerMovement('my-leap', { distance: { regex: /up to (?<feet>\d+) feet/i, fallback: { feet: 10 } } });
>     api.registerMovement('my-surge', { distance: { compute: ({ actor, item, combatant, options }) => 10 } });
> });
> // Also available any time after `init`: game.modules.get('cosmere-advanced-encounters').api.registerMovement(…)
> ```
>
> - `distance`: `{ feet }`; `{ rate: 1 | 0.5 | 0.25 }` (fraction of the mode's speed); `{ regex, fallback? }` (named
>   group `feet`, read in the item description); `{ compute(ctx) }` returning feet, or `null` to ask the player.
>   `ctx.options.consumeResponse` carries the resource spent, when the system gives one.
> - `mode`: `'walk' | 'fly' | 'swim'`; defaults to the token's movement mode.
> - `ask`: variable amount. The player who used the action gets a prompt, in squares, prefilled by `distance` when it
>   can be computed. The action is counted at once; the movement is added when the player confirms. “None” or closing the
>   prompt adds nothing.
> - `texts`: SHA-256 hashes (hex, a prefix is enough) of the action's lowercased plain-text description. With several
>   entries for one id, the one whose hash matches is used; otherwise the first. A single entry always applies.
> - A module's registration replaces the built-in entry for that id.
>
> ### Strike paid by the reaction
>
> The system's opportunity-attack reaction has no roll: the attack is made with a weapon or unarmed. After using it, the
> combatant's next melee weapon strike (or unarmed strike) is paid by that reaction: it takes no action, raises no
> warning and is allowed by “block” even with no action left. The tracker shows it as a reserved action. It is lost if
> not used before the combatant's next turn, or if the reaction is given back. Ranged weapon strikes are not covered
> (an adversary's own strike actions have no attack type, so all of them are).
>
> ### Triggered actions
>
> When an action makes the system use another one (a `use-item` event), only the first one is paid: the triggered
> action costs 0, raises no “not enough actions” warning and is never blocked. It still shows in the tracker, and its
> movement still applies. An object is listed once per chain, and a boss is not asked again which turn to use. A few
> talents that modify an action you pay for are exceptions (a built-in list): their triggered action keeps its cost.
>
> ### Conditions and movement

With the setting “Conditions apply to combatant actions and movement” (on by default):

| Condition | Movement computed from speed (`rate`) | Fixed distance (`feet`, `regex`, `compute`) | Movement left when the condition arrives |
|---|---|---|---|
| Slowed, Prone | halved, once even with both | full | halved |
| Restrained | 0 | full | the part computed from speed is lost |
| Immobilized, Unconscious | 0 | 0 | 0 |

Halves round up to the next foot (25 → 13). A variable amount is prefilled with the reduced value and the answer is kept
as typed; Immobilized or Unconscious asks nothing. Nothing is given back when a condition ends, and going from Slowed to
Prone does not halve again. Movement is spent from the speed part first. When the speed is 0, moving does not use the
“Move” action automatically: it warns, or blocks with “Block movement without action usage”.

### Standing up

With the same setting, the combat tracker row of a Prone combatant has a “Stand up” button, for its owner and the GM,
once the combat has started. It removes Prone, records a free action and takes 5 feet off the combatant's speed until
the start of its next turn, whatever “Refresh combatant actions time” says:

- only movement computed from speed (`rate`) is shortened, before any fraction or halving, never below 0; fixed
  distances and movement already gained are untouched;
- a boss stands up once for its two rows, and the reduction ends at the start of either of its turns;
- removing Prone by hand reduces nothing; restoring the free action in the tracker does not undo standing up;
- there is no button while the combatant is Restrained, Immobilized or Unconscious.

### Conditions, for other modules

What the module itself uses to apply the conditions, on the same `api` object, any time after `init` (combatants need
`ready`). With “Conditions apply to combatant actions and movement” off, conditions change nothing here either.

```js
const api = game.modules.get('cosmere-advanced-encounters').api;
api.getForbiddingStatus(actor, item);   // 'unconscious', or null
if (api.canStandUp(combatant)) await api.standUp(combatant);
api.getSpeed(combatant, 'walk');        // 13 for a speed of 25 while Slowed
```

- `getForbiddingStatus(actor, item)`: the id of the condition that forbids this action to this actor, or `null`. It
  shows no warning. It does not depend on “Action usability check type”, which decides what happens on use (nothing, a
  warning or a refusal), nor on a combat. It does not look at the actions left, nor at what triggers the action.
- `canStandUp(combatant)`: whether the current user can make this combatant stand up now, as for the tracker's button
  (see “Standing up”).
- `standUp(combatant)`: same as the button. Resolves once everything is written: `true`, or `false` when this call did
  not make the combatant stand up (not allowed, already under way, or Prone held by an effect with several conditions,
  which shows a warning).
- `getSpeed(combatant, mode)`: speed in feet for `'walk'`, `'fly'`, `'swim'` or `'blink'`, after standing up and
  conditions; `null` when the actor has no speed in that mode. It is a speed, not the movement left this turn.

### Reserved actions and action cost
>
> Another module can give a combatant actions reserved for some uses, and change what an action costs. Register
> filters and costs once the hook fires (at `ready`), **on every client**: the client that uses an action counts it.
>
> ```js
> Hooks.once('cosmere-advanced-encounters.registerActions', (api) => {
>     api.registerActionFilter('my-module.strikes', ({ item, actor, combatant }) => item.system.id === 'my-strike');
>     api.registerActionCost('my-module.free-strike', ({ item, actor, combatant, cost, triggered }) =>
>         item.system.id === 'my-strike' ? { value: 0 } : undefined);
> });
> // Also available any time after `init`, on the same api object as registerMovement:
> const api = game.modules.get('cosmere-advanced-encounters').api;
> await api.addActionGroup(combatant, { name: 'Strikes', count: 1, filter: 'my-module.strikes' });
> // Reserved reactions:
> await api.addActionGroup(combatant, { name: 'Guard', count: 1, filter: 'my-module.guard', type: 'rea' });
// A reaction that uses no item:
if (api.getRemainingReactions(combatant) > 0) await api.useReaction(combatant, { name: 'Skill test' });
> ```
>
> - `registerActionFilter(id, filter)`: returns `true` for the actions the group accepts. Only the id is saved with the
>   combat. While no filter has that id (module disabled), no action goes to the group.
> - `registerActionCost(id, modifier)`: returns what changes in `cost`, or nothing. `type` is `'act'`, `'rea'`, `'fre'`
>   or `'spe'`; `value` is an integer, 0 or more. Several modifiers apply in registration order, each on the previous
>   result. The cost is computed once per use: the check before the use and the count after it share it. A cost of 0 uses
>   nothing and raises no “not enough actions” warning; the action still shows in the tracker.
> - `addActionGroup(combatant, { name, count, filter, type })`: adds `count` actions (`type: 'act'`, the default) or
>   reactions (`type: 'rea'`) until the combatant's next turn starts,
>   whatever the refresh setting (a refresh at the start of a round removes them too). `name` shows in the tracker's
>   tooltip; a group with the same name is replaced. The caller needs update permission on the combatant.
> - Filters and cost modifiers get `triggered`: `true` for an action used by another one. Its `cost` then starts at a
>   `value` of 0 (except for the built-in exceptions); a modifier can still change it.
> - An action that fits takes its whole cost from a reserved group first, then from the ordinary actions; a cost is never
>   split between groups. A cost of 0 takes nothing from a reserved group.
> - In the tracker, reserved actions and reactions have their own color and, once used, stay in it, greyed. An action
>   included in the one that triggered it shows the same way. Tooltips say which is which.
> - `getRemainingReactions(combatant)`: the ordinary reactions left, reserved ones excluded (a reaction without an item
  cannot be taken from them). `null` while the combatant has no reaction count yet: the caller decides what to do then.
- `useReaction(combatant, { name })`: for a reaction that uses no item (a skill test…). Takes one ordinary reaction,
  listed in the tracker under `name`, where it can be restored, and resolves to `true`. It resolves to `false`, writing
  nothing, when none is left, when there is no count yet, or when the setting "Pull actions from chat" is disabled. The
  caller needs update permission on the combatant (its owner or the GM). A boss has two combatants: the caller picks one
  of them (their reactions are shared, so the count is the same on both).
- To give a group every turn, call `addActionGroup` on the active GM's client (`game.user.isActiveGM`), from a
>   `combatTurnChange` listener added at `ready` or later, so that it runs after this module's own refresh.
> - Ids are global: registering an id again replaces it. Prefix yours with your module's id.
>
> ### Surprised
>
> With the setting "Conditions apply to combatant actions" (on by default):
>
> - At the end of a combatant's turn, Surprised is removed, with a chat message, if it was already there when the turn
>   started. Received during its own turn, it lasts until the end of the next one. A turn ends with the "End Turn" button,
>   by activating another combatant, or at the next round.
> - The reaction Surprised took does not come back with this removal: it returns at the next refresh (see "Refresh
>   combatant actions time"). Removing Surprised by hand still gives it back at once.
> - A boss loses it at the end of the first of its two turns.
> - Choosing a fast turn for a Surprised combatant shows a warning; nothing is blocked unless the GM chose "block" (see
>   below).
> - Surprised and Stunned do not add up: when both are there, Stunned alone counts (two actions less, not three).
>
> ### Surprised and Unconscious: slow turn, fast turn marked
>
> With the same setting:
>
> - A combatant who gets Surprised or Unconscious **before playing** in the round switches to a slow turn. One who has
>   already played (or is playing) keeps its speed. At the start of each round, those who still have the state and have
>   not played switch to a slow turn again.
> - A boss has no turn to switch: its **fast line** is greyed and crossed out in the tracker (it keeps only the slow
>   one), with a tooltip. Activating that line anyway shows the same warning, and is refused with "block".
> - While the combatant has one of them, the fast turn control in the tracker is greyed and crossed out, with a tooltip
>   that says why. Another module (a HUD, for instance) reads the same two things: the actor's statuses and the setting
>   "Action usability check type".
> - Choosing a fast turn anyway shows a warning, and is refused only when "Action usability check type" is set to "Warn
>   the player and block the action" (GM and players alike).
> - An Unconscious character who uses an action other than the two the rules still allow gets a warning, or is refused
>   with "block"; "Nothing" lets it through. A triggered action follows the action that started it.
> - At the end of an Unconscious player character's turn, a chat message (to the GM and the owners) has a button
>   "Regain consciousness": Unconscious is removed (Prone stays) and health goes from 0 to 1. With the module Cosmere
>   Advanced Cards, which already offers "Remove Unconscious" once health is back above 0, the message comes only when
>   health is 0. An NPC regains consciousness when it regains health: no message.
>
> ### Conditions from a character or from their items
>
> Stunned, Surprised and Disoriented count the same whether the effect is on the character or in one of their items (an
> injury, for instance) and transferred to them:
>
> - Adding or enabling such an effect (or adding the item) takes the reaction; removing or disabling it gives the
>   reaction back, once no active condition takes it anymore.
> - An item effect that is not transferred, or a disabled one, does nothing.
> - Only effects placed directly on the character are removed at the end of the turn. The module never removes or
>   disables an item's effect: the item, or the module that added it, decides when it ends.
> - Surprised stopped by another module right as a turn ends (within 3 seconds) does not give the reaction back before
>   the next turn, and a boss is not penalized a second time on its other turn.
>
> ### In-game tests (maintainers)

Not run in CI: they run on a Windows machine through a local Foundry test-bench service (test queue, disposable
licensed Foundry 13 instances, Stormlight and Mistborn content cached from an account that owns it), reached through
the `FOUNDRY_BANCS_JETON` environment variable (address `127.0.0.1:47300` unless `FOUNDRY_BANCS_URL` or `FOUNDRY_BANCS_PORT` says otherwise). Without the service,
the in-game tests stop with "banc en jeu non disponible". The bench kit is in `tests/e2e/kit/`.

```
npm run test:e2e                         # build, then Playwright + Quench through the bench service
npm run test:e2e:cards                   # with Cosmere Advanced Cards
npm run test:e2e:v14                     # Foundry 14, through the bench service, without the content modules
MANIFEST_URL=<…/module.json> npm run test:release   # installs a published release by its manifest URL (own instance)
```

The Cosmere system has no upstream Foundry 14 release: `test:e2e:v14` uses the ported system that the bench service provides
for that version. The rules modules are not available there, so tests on their content run on Foundry 13 only.
`test:release` starts its own instance with the launcher in
`tests/e2e/lanceur/`: `E2E_KEEP=1` leaves it running after the tests, `E2E_INSTANCE` names it; it is separate from your
own Foundry data and is stopped by its pid.

`tests/e2e/` plays each case from the actor sheet with a real mouse, as GM and as a player, through the system's
dialogs. It also clicks the combat tracker's rows.

### Auditing the built-in list (maintainers)
>
> Run by hand when the system or a content module changes, on a machine that has the up-to-date content:
>
> ```
> npm run audit:movement -- <Foundry Data folder, or system/module folders…> [--rapport <file>]
> ```
>
> It reads a copy of the compendiums and reports activatable actions that mention movement or distance and have not
> been reviewed, reviewed actions whose text changed, and listed actions that disappeared. It exits with `1` while
> anything is left to review. The detailed report quotes licensed text: it is written outside the repository
> (default `~/.cache/audit-deplacement/rapport.md`). It proposes a verdict and never records one: after reviewing,
> add the action by hand to `src/module/movement/builtin-list.ts` (it moves its user) or
> `scripts/movement-reviewed.json` (it does not; hashes only, no effect in game). Pass every content folder at once:
> an action absent from the folders given is reported as disappeared.

---

# Cosmere Advanced Encounters

A module that will be updated to add combat-specific automations and enhancements which are too potentally videogamey for the main Cosmere RPG project.

## Current Features

 - Adds an action tracker to each combatant in a combat, with each action type clickable for manual usage/restoration of actions/reactions
 - The action tracker resets on the start of every combatant's turn, on the start of every round, or never (configurable by setting)
 - Pulls actions used in the chat onto the combatant tracker for easy viewing (configurable by setting)

Manifest:

`https://raw.githubusercontent.com/posadist-revolution/cosmere-advanced-encounters/refs/heads/main/src/module.json`

### Images

GM view of the first Stonewalkers combat tracker, hovering over a bandit's use of the "shove" action:

<img width="295" height="876" alt="image" src="https://github.com/user-attachments/assets/ee8e1421-2c8a-4f23-a1ea-2c3c3d99b07e" />

Player view of the same combat tracker, with observation permissions for Tet Rebin:

<img width="297" height="731" alt="image" src="https://github.com/user-attachments/assets/5bee43d2-0ec9-4e14-9ea5-fd0a7fdd04d1" />
