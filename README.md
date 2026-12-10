# Cosmere Advanced Encounters (fork)

> **This is a fork** of [posadist-revolution/cosmere-advanced-encounters](https://github.com/posadist-revolution/cosmere-advanced-encounters) (MIT).
> It keeps the same module id, so it installs **in place of** the original and keeps your combats' data.
> All credit for the module goes to its original author; this fork only aims to fix the movement that actions add
> to a combatant, and to offer the fix upstream if the authors want it.
>
> - Install: uninstall the original module, then install with the manifest
>   `https://github.com/Duncan-Idaho/cosmere-advanced-encounters/releases/latest/download/module.json`.
>   Going back: uninstall the fork and install the original from Foundry's package browser.
> - Written with the help of an AI assistant (Claude), reviewed and tested by a human.
> - Unofficial, non-commercial fan content. It contains no rules text: the built-in list of actions that move their
>   user is keyed by a SHA-256 hash of each action's id. Anyone who owns the content can recompute those hashes; the
>   hash keeps action names out of this repository, it does not hide them from content owners.
> - Issues about this fork go [here](https://github.com/Duncan-Idaho/cosmere-advanced-encounters/issues), not upstream.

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
