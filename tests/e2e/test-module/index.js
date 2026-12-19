// Un module tiers qui déclare ses actions, comme le décrit le README : le hook, puis l'API.
// Les identifiants sont inventés pour le banc.
globalThis.Hooks.once('cosmere-advanced-encounters.registerMovement', (api) => {
    api.registerMovement('cae-e2e-fixed', { distance: { feet: 35 } });
    api.registerMovement('cae-e2e-ask', { distance: { feet: 20 }, ask: true });
});
// Actions réservées et coût modifié ; un groupe est redonné à chaque tour quand l'essai le demande.
globalThis.Hooks.once('cosmere-advanced-encounters.registerActions', (api) => {
    api.registerActionFilter('cae-e2e.reserved', ({ item }) => item.system.id === 'cae-e2e-reserved');
    api.registerActionCost('cae-e2e.free', ({ item }) => (item.system.id === 'cae-e2e-free' ? { value: 0 } : undefined));
    globalThis.Hooks.on('combatTurnChange', (combat, _prior, current) => {
        const combatant = combat.combatants.get(current.combatantId);
        if (!globalThis.caeE2eEachTurn || !combatant || !globalThis.game.user.isActiveGM) return;
        api.addActionGroup(combatant, { name: 'Banc réserve', count: 1, filter: 'cae-e2e.reserved' });
    });
});
