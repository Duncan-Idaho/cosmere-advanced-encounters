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
