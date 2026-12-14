# Cosmere Advanced Encounters (fork): Release 1.3.1.5
<sup>2026-12-14</sup>

First stable release of the fork, based on upstream 1.3.1. It installs **in place of** the original module (same id) and
keeps your combats' data. Requires the Cosmere RPG system 3 (verified on 3.1.2).

## Changes from upstream 1.3.1
- **Movement added by an action** comes from a list: the module's built-in list, or a registration by another module
  (see the README). Action descriptions are no longer parsed; an unlisted action adds no movement.
- **Variable movement**: the player who used the action is asked for the distance, in squares.
- A movement limited to the ground opens walking, even when the token is flying.
- **Combat tracker**: clicking a combatant's row, or the start of its turn, selects its token (world settings).
- **Foundry 14** can install the module. It stays verified on Foundry 13, and the system has no Foundry 14 release yet.

## Install
`https://github.com/Duncan-Idaho/cosmere-advanced-encounters/releases/latest/download/module.json`
