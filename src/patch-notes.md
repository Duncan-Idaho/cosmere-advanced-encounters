### Patch 2.0.5
<sup>2027-01-02</sup>

Moving a token that has to stop on the way (a Region with a behavior on its edge, or a waypoint added while dragging):

- Fixed: when the module refused such a move and restarted it (no movement left, or the automatic Move action), the token stopped at that point instead of reaching its destination
- Changed: the remaining movement and actions are now checked against the whole trip, not only its first part

<br>

----
### Patch 2.0.4
<sup>2027-01-01</sup>

Maintaining an action (Cosmere Enhanced System 1.22.0 or later):

- Fixed: using an action again while its effect lasts now counts as a free action, as the enhanced system says, instead of one action. This also holds when the start-of-turn window maintains it
- Changed: an action whose item carries no cost now counts the one the enhanced system’s catalogue gives for it (actions or a reaction)

<br>

----
### Patch 2.0.3
<sup>2026-12-31</sup>

Moving a token further than its actions allow:

- Fixed: on Foundry 14, the browser froze. The token now moves, or is refused if “Block movement without action usage” is on, with a single warning
- Fixed (Foundry 13 and 14): one long drag could use the automatic Move twice for a single action

<br>

----
### Patch 2.0.2
<sup>2026-12-31</sup>

Verified on the Cosmere RPG system 3.2.1 (Foundry 13). No change in behaviour.

<br>

----
### Patch 2.0.1
<sup>2026-12-26</sup>

Adversaries and the strike paid by the opportunity-attack reaction:

- Fixed: an adversary's ranged strike was paid by the reaction; it now costs an action
- Fixed: an adversary's melee attack without a strike id cost an action on top of the reaction; it is now paid by it

For other modules: `combatant.canUseItem(item)` is now documented in the README.

<br>

----
### Release 2.0.0
<sup>2026-12-25</sup>

Requires Cosmere Enhanced System 1.1.0 or later. See the notes of the release for what to do before relaunching your world.

<br>

----
### Patch 1.9.0.2 (pre-release of 2.0)
<sup>2026-12-25</sup>

No more false “Compatibility Risk” on Cosmere Enhanced System in Foundry's module list.

<br>

----
### Patch 1.9.0.1 (pre-release of 2.0)
<sup>2026-12-25</sup>

Requires Cosmere Enhanced System 1.0.0 or later. See the notes of the release for what to do before relaunching your world.

<br>

----
### Patch 1.3.1.20
<sup>2026-12-24</sup>

Foundry 14:

- Fixed: the Disoriented vision limit did not apply on Foundry 14
- Verified on Foundry 14, with a Cosmere system ported to that version (3.2.0.1, not an upstream release). The rules
  modules were **not** tested on Foundry 14

<br>

----
### Patch 1.3.1.19
<sup>2026-12-22</sup>

For other modules (see the README, "Conditions, for other modules"): `getForbiddingStatus` tells which condition forbids
an action, `canStandUp` and `standUp` make a Prone combatant stand up, and `getSpeed` gives a combatant's speed after
conditions. Nothing changes without such a module.

<br>

----
### Patch 1.3.1.18
<sup>2026-12-22</sup>

After the system's opportunity-attack reaction, the strike that goes with it is paid by the reaction:

- The next melee weapon strike or unarmed strike takes no action, with no warning, and is allowed by “block” with no action left
- It is shown in the tracker as a reserved action, and lost at the combatant's next turn or if the reaction is given back
- Ranged weapon strikes still cost an action (an adversary's own strike actions cannot be told apart and are all covered)

<br>

----
### Patch 1.3.1.17
<sup>2026-12-22</sup>

Disoriented reduces vision in more cases (setting “Disoriented: vision reduced to the senses range”, still off by default), whether or not the scene uses token vision:

- A token whose sight range was set by hand to see far is now reduced too; its own range comes back when the condition ends
- What allies see (Observer permission) no longer adds to what the Disoriented character's player sees; selecting another token of theirs gives the normal view
- The view stays right when the scene is redrawn during the condition
- The setting now applies at once the first time it is saved, even to characters already Disoriented
- The description of the setting says what it does with and without token vision

<br>

----
### Patch 1.3.1.16
<sup>2026-12-22</sup>

Undone movement:

- A movement reverted with `revertRecordedMovement` (macro or module) no longer costs movement budget, is no longer refused for lack of budget, and no longer spends a Move action
- The module does not give back the cost of the reverted movement: that is up to whatever reverts it

<br>

----
### Patch 1.3.1.15
<sup>2026-12-21</sup>

Surprised and Unconscious in the combat tracker:

- A combatant who gets Surprised or Unconscious before playing switches to a slow turn, and again at the start of each round while the state lasts
- A boss keeps only its slow turn: its fast line is greyed and crossed out; activating it warns (or is refused with “block”)
- Their fast turn control is greyed and crossed out, with a tooltip that says why
- Choosing a fast turn anyway warns, and is refused only with the setting “Action usability check type” on “block”
- An Unconscious character using an action other than the two it can still do gets a warning (or is refused with “block”)
- At the end of an Unconscious player character's turn, a message offers “Regain consciousness”: Unconscious is removed
  (Prone stays) and health goes from 0 to 1
- Stunned and Surprised together still count as Stunned alone (two actions less)
- French texts added

<br>

----
### Patch 1.3.1.14
<sup>2026-12-21</sup>

Disoriented now reduces vision:

- New world setting “Disoriented: vision reduced to the senses range” (off by default)
- A Disoriented character's tokens only see within the range of their senses (Awareness 5/10/20/50/100 ft; Awareness 9+ is not affected), even in daylight; all detection modes are bounded
- Also works on scenes where token vision is off: only that player's screen is reduced (the scene is not changed), and the rest of the map is shown dimmed
- The original vision values are restored when the condition ends
- French texts added

<br>

----
### Patch 1.3.1.13
<sup>2026-12-21</sup>

Afflicted damage is now applied automatically:

- The damage is applied right after the roll, with the system's usual damage-taken card and its undo button
- New world setting “Afflicted: boss turns”: a boss takes the damage at the end of its fast turn, its slow turn (default) or both; a combatant with a single turn takes it at the end of that turn
- French texts added

<br>

----
### Patch 1.3.1.12
<sup>2026-12-21</sup>

An Afflicted combatant takes its damage at the end of each of their turns:

- Each Afflicted effect (items included) rolls the damage written in its brackets, such as [1d4 vital], and posts a damage card with the usual apply button
- Several Afflicted effects: one roll each
- An effect whose damage cannot be read only posts a reminder in the chat
- Adversaries too; a boss at the end of each of its two turns
- World setting “Afflicted deals its damage” (on by default) to turn it off
- French texts added

<br>

----
### Patch 1.3.1.11
<sup>2026-12-20</sup>

An Empowered combatant gets their Investiture back to its maximum, without spending spheres:

- At the start of each of their turns, with a short chat message
- When the encounter begins (one message for everyone), even if they are Surprised
- Adversaries too
- World setting “Empowered refills Investiture” (on by default) to turn it off
- French texts added

<br>

----
### Patch 1.3.1.10
<sup>2026-12-20</sup>

Stunned, Surprised and Disoriented now count the same whether the effect is on the character or in one of their items
(an injury, for instance):

- Adding, removing, enabling or disabling such an effect takes or gives back the reaction, without errors in the console
- The reaction comes back only once no active condition takes it anymore
- The module never ends an item's effect; only Surprised placed directly on the character is removed at the end of the turn
- A boss whose Surprised is stopped by another module at the end of its first turn is not penalized on the second one

<br>

----
### Patch 1.3.1.9
<sup>2026-12-20</sup>

For other modules (see the README, "Reserved actions and action cost"): `getRemainingReactions` reads the ordinary
reactions left, and `useReaction` takes one for a reaction that uses no item, such as a skill test.
Nothing changes without such a module.

<br>

----
### Patch 1.3.1.8
<sup>2026-12-19</sup>

Extra actions stand out in the combat tracker:

- Reserved actions and reactions have their own color; once used, they stay, in that color, greyed
- An action or reaction included in another one shows in that color, greyed
- Tooltips say which is which

For other modules (see the README, "Reserved actions and action cost"): `addActionGroup` can also reserve reactions.

<br>

----
### Patch 1.3.1.7
<sup>2026-12-19</sup>

**Existing worlds behave differently after this update.** The setting “Conditions apply to combatant actions and
movement” (world, on by default), which so far only changed actions, now also changes movement and Surprised.
To keep the previous behaviour, turn it off in the module settings; this also stops conditions from changing actions.

Conditions, with this setting on (see the README, "Conditions and movement" and "Surprised"):

- Slowed and Prone halve movement computed from speed, and what is left when they arrive during a turn
- Restrained removes movement computed from speed; Immobilized and Unconscious remove all movement
- With no speed left, the automatic "Move" action is not spent
- A Prone combatant gets a "Stand up" button in the combat tracker: free action, speed reduced by 5 until its next turn
- Surprised is removed at the end of the turn, and choosing a fast turn while Surprised shows a warning

When an action makes the system use another one, only the first one is paid:

- The triggered action costs 0, is never blocked and raises no warning; it still shows in the tracker
- A few talents that modify an action you pay for keep its cost
- A boss is not asked twice which turn to use
- Two actions recorded at almost the same time no longer lose one of them

For other modules (see the README, "Triggered actions"): filters and cost modifiers get `triggered`.

<br>

----
### Patch 1.3.1.6
<sup>2026-12-19</sup>

For other modules (see the README, "Reserved actions and action cost"):

- A module can give a combatant actions reserved for some uses, until its next turn starts
- A module can change what an action costs; a cost of 0 uses nothing and raises no warning

In the combat tracker:

- Reserved actions have their own button, named in its tooltip
- Restoring a used action gives it back to the group it was taken from

Nothing else changes without such a module. Combats saved with an earlier version keep their data.

<br>

----
