// Attente d'état pour les essais : les gestionnaires de hooks asynchrones (ceux du module essayé et des autres) sont
// suivis, et `api.idle()` rend la main quand tous ont fini, y compris ceux qu'ils ont déclenchés. Un essai qui vérifie
// que « rien ne se passe » attend ce repos au lieu d'une durée. Posé au chargement du module d'essai : les gestionnaires
// déjà inscrits sont enveloppés, les suivants le sont à leur inscription.
const pending = new Set();
const ORIGINAL = Symbol('cae-e2e-original');
function track(result) {
    if (!result || typeof result.then !== 'function') return;
    pending.add(result);
    const forget = () => pending.delete(result);
    result.then(forget, forget);
}
function wrap(fn) {
    if (typeof fn !== 'function' || fn[ORIGINAL]) return fn;
    const wrapped = function (...args) {
        const result = fn.apply(this, args);
        track(result);
        return result;
    };
    wrapped[ORIGINAL] = fn;
    return wrapped;
}
{
    const Hooks = globalThis.Hooks;
    for (const entries of Object.values(Hooks.events)) for (const entry of entries) entry.fn = wrap(entry.fn);
    const on = Hooks.on.bind(Hooks);
    const off = Hooks.off.bind(Hooks);
    Hooks.on = (hook, fn, options) => on(hook, wrap(fn), options);
    // Hooks.off(hook, fn) compare la fonction inscrite : la fonction d'origine retrouve son enveloppe.
    Hooks.off = (hook, fn) => {
        if (typeof fn === 'function') {
            const entry = Hooks.events[hook]?.find((e) => e.fn === fn || e.fn[ORIGINAL] === fn);
            if (entry) return off(entry.id);
        }
        return off(hook, fn);
    };
}
async function idle() {
    while (pending.size) await Promise.allSettled([...pending]);
}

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
// Remise à zéro du kit de banc, après chaque essai (session MJ) : l'état que le module d'essai garde hors des
// documents.
globalThis.Hooks.once('init', () => {
    globalThis.game.modules.get('cae-e2e-fixtures').api = {
        idle,
        remiseAZero() {
            globalThis.caeE2eEachTurn = false;
        },
    };
});
