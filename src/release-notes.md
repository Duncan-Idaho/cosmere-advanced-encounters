# Cosmere Advanced Encounters (fork): Release 2.0.0
<sup>2026-12-25</sup>

**Back up your world, and install everything before you launch it.** From this version on, the module requires
**Cosmere Enhanced System** 1.1.0 or later, which now holds the rules of conditions. Old and new versions do not mix:
rules would apply twice, or not at all.

1. Back up the world.
2. Install Cosmere Enhanced System and the new versions of the other modules of the family you use (Cosmere Advanced
   Cards, Encounter HUD, Stormlight Spheres), **before** relaunching the world. If the new version of one of them is not
   out yet, disable it or stay on 1.3.1.20.
3. Launch the world once as GM: Cosmere Enhanced System takes over this module's old settings.

## What changes in play

- Surprised, Afflicted, Empowered, Disoriented's vision and regaining consciousness are now handled, and set, in Cosmere
  Enhanced System. Turns, actions, reactions and movement are meant to stay the same as in 1.3.1.20
- No more chat messages about conditions. **Without Cosmere Advanced Cards, these automations only show through Foundry
  and the system** (the effect goes away, health changes)
- “Stand up” now uses the character's “Stand Up” action, which a GM adds from the settings of Cosmere Enhanced System.
  It posts the system's card, slows walking only, and is listed in the tracker only with “Pull actions from chat”
- “Regain consciousness” is an action too, from Cosmere Enhanced System. It removes Unconscious and leaves health at 0;
  the old button also set it to 1. The reminder at the end of the turn is now a card of Cosmere Advanced Cards
- Without a GM connected, a condition put on by a player still takes or gives back the reaction and shortens the movement
  left. Turn changes (actions refreshed, Surprised that ends, Afflicted damage) still need a GM
- Fixed: when a Surprised combatant took its turn right after another Surprised one, without “End Turn”, it was neither
  penalized nor freed
- Update between two fights: in a fight already under way, a reaction taken by a condition before the update comes back
  only at the next refresh

## For other modules

- Removed: `registerMovement` (use `ces.catalog.register`), `getForbiddingStatus` (`ces.usable`), `getSpeed`
  (`ces.data(actor).speed`), `canStandUp` and `standUp` (the “Stand Up” action). `{ regex }` and `{ compute }` distances
  are gone
- `addActionGroup` at every turn: call it from `ces.turns.on('turnStart', …)`, no longer from `combatTurnChange` (see the
  README)
- Unchanged: `registerActionFilter`, `registerActionCost`, `addActionGroup`, `getRemainingReactions`, `useReaction`

## Install
`https://github.com/Duncan-Idaho/cosmere-advanced-encounters/releases/latest/download/module.json`
