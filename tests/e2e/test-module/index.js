// Un module tiers qui déclare ses actions, comme le décrit le README : le hook, puis l'API.
// Les identifiants sont inventés pour le banc.
globalThis.Hooks.once('cosmere-advanced-encounters.registerMovement', (api) => {
    api.registerMovement('cae-e2e-fixed', { distance: { feet: 35 } });
    api.registerMovement('cae-e2e-ask', { distance: { feet: 20 }, ask: true });
});
