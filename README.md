# Cosmere Advanced Encounters (fork)

## About this module

A personal module, shared publicly in case it helps someone else. It is written with AI assistance and developed separately: it is not affiliated with The Metalworks or with any community module, and it does not aim to replace any of them. No contributions or requests are sent to those projects.

> **This is a fork** of [posadist-revolution/cosmere-advanced-encounters](https://github.com/posadist-revolution/cosmere-advanced-encounters) (MIT).
> It keeps the same module id, so it installs **in place of** the original and keeps your combats' data.
> All credit for the module goes to its original author; this fork only aims to fix the movement that actions add
> to a combatant.
>
> - Requires the **Cosmere RPG system 3** (verified on 3.2.1). Worlds still on system 2.x should keep the original.
> - Requires the module [Cosmere Enhanced System](https://github.com/Duncan-Idaho/cosmere-enhanced-system) 1.1.0 or later,
>   which holds the rules of conditions (Foundry offers to install it). There is no fallback without it.
> - Runs on Foundry 13 and 14. On Foundry 14 it is tested with a Cosmere system ported to that version (3.2.0.1, not an
>   upstream release), with the official rules modules.
> - Install: uninstall the original module, then install with the manifest
>   `https://github.com/Duncan-Idaho/cosmere-advanced-encounters/releases/latest/download/module.json`.
>   Going back: uninstall the fork and install the original from Foundry's package browser.
> - Written with the help of an AI assistant (Claude), reviewed and tested by a human.
> - Unofficial, non-commercial fan content. It contains no rules text; its short built-in lists of actions are keyed by
>   a SHA-256 hash of each action's id.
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
> An action adds movement to its combatant's budget only if Cosmere Enhanced System knows it: from data on the item, from
> another module, or from its built-in list. An unknown action adds nothing (it still counts as a used action).
>
> Other modules declare their own actions by `item.system.id`, in the catalogue of Cosmere Enhanced System (this replaces
> `registerMovement`, removed in 2.0):
>
> ```js
> Hooks.once('cosmere-enhanced-system.init', (ces) => {
>     ces.catalog.register('my-module', {
>         'my-dash': { movement: { distance: { rate: 1 } } },                  // the mode's full speed
>         'my-step': { movement: { distance: { feet: 5 }, mode: 'walk' } },
>         'my-surge': { movement: { distance: { feet: 10 }, ask: true } },
>     });
> });
> ```
>
> - `distance`: `{ feet }` or `{ rate: 1 | 0.5 | 0.25 }` (fraction of the mode's speed).
> - `mode`: `'walk' | 'fly' | 'swim'`; defaults to the token's movement mode.
> - `ask`: variable amount. The player who used the action gets a prompt, in squares, prefilled by `distance`. The action
>   is counted at once; the movement is added when the player confirms. “None” or closing the prompt adds nothing.
>
> ### Strike paid by the reaction
>
> The system's opportunity-attack reaction has no roll: the attack is made with a weapon or unarmed. After using it, the
> combatant's next melee weapon strike (or unarmed strike) is paid by that reaction: it takes no action, raises no
> warning and is allowed by “block” even with no action left. The tracker shows it as a reserved action. It is lost if
> not used before the combatant's next turn, or if the reaction is given back. Ranged weapon strikes are not covered.
>
> An adversary's own attacks have no weapon, so the module reads the start of their description (`Attack +…; Reach …` or
> `Range …`): an attack with a reach is covered, with or without a strike id; a ranged one is not. The reaction pays one
> action only. If the description has no such start (rewritten or translated text), only the actions whose id starts
> with `strike-` are covered, ranged ones included.
>
> ### Triggered actions
>
> When an action makes the system use another one (a `use-item` event), only the first one is paid: the triggered
> action costs 0, raises no “not enough actions” warning and is never blocked. It still shows in the tracker, and its
> movement still applies. An object is listed once per chain, and a boss is not asked again which turn to use. A few
> talents that modify an action you pay for are exceptions (a built-in list): their triggered action keeps its cost.
>
> ### Conditions

What a condition does, when it starts and when it ends are the rules of
[Cosmere Enhanced System](https://github.com/Duncan-Idaho/cosmere-enhanced-system) and are set there: Surprised that ends
with the turn, Afflicted damage, Empowered, regaining consciousness, Disoriented's vision. This module sends no chat
message about conditions. Without Cosmere Advanced Cards, those automations only show through Foundry and the system
(the effect goes away, health changes).

With the setting “Conditions apply to combatant actions and movement” (on by default), this module applies the result to
the combat tracker:

- **Actions and reactions**: what a condition takes is taken off when the combatant's actions are refreshed. Received in
  between, it takes the reaction at once; ended, it gives it back at once, except when it ends with the turn (the reaction
  then returns at the next refresh). Stunned and Surprised do not add up.
- **Fast turn**: a combatant who gets a condition that forbids the fast turn **before playing** in the round switches to a
  slow turn. In the tracker, the fast turn control is greyed and crossed out, with a tooltip that says why; for a boss, it
  is its fast line. Choosing it anyway shows a warning, and is refused only when “Action usability check type” is set to
  “Warn the player and block the action”.
- **Forbidden actions**: using an action that a condition forbids gets a warning, or is refused with “block”; “Nothing”
  lets it through. If Cosmere Enhanced System is set to refuse it, only its own warning shows.
- **Movement**: see below.

**Without a GM connected**, players keep playing their own characters: actions are used and counted, “Stand up” and
“Regain Consciousness” work, and a condition still takes or gives back the reaction and shortens the movement left. What
happens when a turn or a round changes (actions refreshed, Surprised that ends, Afflicted damage) needs a GM.

With the setting off, conditions change nothing in this module; they still start and end by the rules of Cosmere Enhanced
System.

| Condition | Movement computed from speed (`rate`) | Fixed distance (`feet`) | Movement left when the condition arrives |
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
once the combat has started. It uses the character's “Stand Up” action, which comes from Cosmere Enhanced System: that
action removes Prone and slows the character until the start of its next turn. It is counted like any free action.

- A character without that action keeps the button, greyed: it says what is missing. A GM adds the action to every
  character from the settings of Cosmere Enhanced System.
- Like any action, it posts the system's card in the chat, and is listed in the tracker only with “Pull actions from chat”.
- There is no button while a condition forbids standing up.

### Cost of an action

The cost of a use is the one the Cosmere Enhanced System catalogue gives for the item at that moment (`api.catalog.find(item).cost`),
when it gives one, else the one written on the item. So an action maintained by using it again (Cosmere Enhanced System 1.22.0 or
later) counts as a free action while its effect lasts, and an action whose item carries no cost counts the catalogue’s.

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
> // Also available any time after `init`, on the the module's api object:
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
> - `combatant.canUseItem(item)` (a method of the module's combatant, not of `api`): `true` if this combatant has the
  actions or reactions that the item costs, with the cost modifiers applied, reserved groups included. A free or special
  action and a cost of 0 give `true`. It only counts: it ignores conditions (`ces.usable` tells what they forbid) and the
  “Action usability check type” setting. A boss has two combatants, each with its own actions.
> - `getRemainingReactions(combatant)`: the ordinary reactions left, reserved ones excluded (a reaction without an item
  cannot be taken from them). `null` while the combatant has no reaction count yet: the caller decides what to do then.
- `useReaction(combatant, { name })`: for a reaction that uses no item (a skill test…). Takes one ordinary reaction,
  listed in the tracker under `name`, where it can be restored, and resolves to `true`. It resolves to `false`, writing
  nothing, when none is left, when there is no count yet, or when the setting "Pull actions from chat" is disabled. The
  caller needs update permission on the combatant (its owner or the GM). A boss has two combatants: the caller picks one
  of them (their reactions are shared, so the count is the same on both).
- To give a group every turn, call `addActionGroup` from a turn handler of Cosmere Enhanced System, registered in the
>   `registerActions` hook or later, so that it runs after this module's own refresh (a `combatTurnChange` listener now runs
>   before it, and the group would be removed):
>   `ces.turns.on('turnStart', 'my-module.reserve', async ({ combat, combatant }) => { … })`. It runs on the active GM's
>   client only.
> - Ids are global: registering an id again replaces it. Prefix yours with your module's id.
>
> ### In-game tests (maintainers)

Not run in CI: they run on a Windows machine through a local Foundry test-bench service (test queue, disposable
licensed Foundry 13 instances, Stormlight and Mistborn content cached from an account that owns it), reached through
the `FOUNDRY_BANCS_JETON` environment variable (address `127.0.0.1:47300` unless `FOUNDRY_BANCS_URL` or `FOUNDRY_BANCS_PORT` says otherwise). Without the service,
the in-game tests stop with "banc en jeu non disponible". The bench kit is in `tests/e2e/kit/`.

```
npm run test:e2e                         # build, then Playwright + Quench through the bench service
npm run test:e2e:cards                   # with Cosmere Advanced Cards
npm run test:e2e:baseline                # plays 1.3.1.20 to record the turns that parity.spec.ts compares with
npm run test:e2e:v14                     # Foundry 14, through the bench service
MANIFEST_URL=<…/module.json> npm run test:release   # installs a published release by its manifest URL (own instance)
```

The Cosmere system has no upstream Foundry 14 release: `test:e2e:v14` uses the ported system that the bench service provides
for that version, and the same rules modules as on Foundry 13.
`test:release` starts its own instance with the launcher in
`tests/e2e/lanceur/`: `E2E_KEEP=1` leaves it running after the tests, `E2E_INSTANCE` names it; it is separate from your
own Foundry data and is stopped by its pid.

`tests/e2e/` plays each case from the actor sheet with a real mouse, as GM and as a player, through the system's
dialogs. It also clicks the combat tracker's rows.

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
