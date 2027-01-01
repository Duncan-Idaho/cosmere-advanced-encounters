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
// Horloge du client avancée à la demande : un délai du module mesuré par Date.now() (fenêtre de fin de tour) passe
// sans être attendu. Le décalage ne fait que croître : le temps du client ne recule jamais.
let offset = 0;
{
    const now = Date.now.bind(Date);
    Date.now = () => now() + offset;
}
function advanceClock(ms) {
    offset += ms;
}
// La vue de chaque scène (position et zoom) telle que le canevas l'a ouverte : un essai la déplace, la remise à zéro la
// rend.
const views = new Map();
globalThis.Hooks.on('canvasReady', (canvas) => {
    if (views.has(canvas.scene.id)) return;
    const { x, y } = canvas.stage.pivot;
    views.set(canvas.scene.id, { x, y, scale: canvas.stage.scale.x });
});
async function restoreView() {
    const { canvas, game, foundry } = globalThis;
    if (!canvas?.ready) return;
    const active = game.scenes.active;
    if (active && canvas.scene.id !== active.id) await active.view();
    foundry.canvas.animation.CanvasAnimation.terminateAnimation('canvas.animatePan');
    const view = views.get(canvas.scene.id);
    if (view) canvas.pan(view);
}
// Sans limite : jusqu'au repos. Avec une limite (ms) : rend false si le repos n'est pas venu à temps (un gestionnaire
// qui attend la réponse à un dialogue ne finit qu'une fois le dialogue répondu).
const enhancedSystem = () => globalThis.game.modules.get('cosmere-enhanced-system')?.api;
async function idle(limit) {
    const until = limit === undefined ? Infinity : Date.now() + limit;
    // La file des tours du socle, réglée chez le MJ actif, n'est rendue par aucun hook. Sa fin peut relancer des hooks.
    const queue = enhancedSystem()?.turns.settled();
    if (queue) track(queue);
    while (pending.size) {
        const left = until - Date.now();
        if (left <= 0) return false;
        const all = Promise.allSettled([...pending]);
        if (left === Infinity) await all;
        else await Promise.race([all, new Promise((resolve) => globalThis.setTimeout(resolve, left))]);
    }
    return true;
}

// Un module tiers qui déclare ses actions au catalogue du socle, et réserve une action à chaque tour quand l'essai le
// demande, comme le décrit le README. Les identifiants sont inventés pour le banc.
globalThis.Hooks.once('cosmere-enhanced-system.init', (ces) => {
    ces.catalog.register('cae-e2e-fixtures', {
        'cae-e2e-fixed': { movement: { distance: { feet: 35 } } },
        'cae-e2e-ask': { movement: { distance: { feet: 20 }, ask: true } },

        // Réutilisée tant que dure son effet, elle le maintient pour une action gratuite.
        'cae-e2e-maintain': {
            applies: [{ status: 'focused', target: 'self', on: 'use', duration: { value: 1, units: 'rounds' } }],
            maintain: { cost: { type: 'fre' } },
        },
    });
});
globalThis.Hooks.once('cosmere-advanced-encounters.registerActions', (api) => {
    api.registerActionFilter('cae-e2e.reserved', ({ item }) => item.system.id === 'cae-e2e-reserved');
    api.registerActionCost('cae-e2e.free', ({ item }) => (item.system.id === 'cae-e2e-free' ? { value: 0 } : undefined));
    enhancedSystem()?.turns.on('turnStart', 'cae-e2e-fixtures.reserve', async ({ combat, combatant: id }) => {
        const combatant = globalThis.game.combats.get(combat)?.combatants.get(id);
        if (!globalThis.caeE2eEachTurn || !combatant) return;
        await api.addActionGroup(combatant, { name: 'Banc réserve', count: 1, filter: 'cae-e2e.reserved' });
    });
});
// Remise à zéro du kit de banc, après chaque essai, dans chaque session : la vue et l'état que le module d'essai garde
// hors des documents. La vision n'est pas à rendre : aucun essai ne change celle des jetons ni de la scène préparée.
globalThis.Hooks.once('init', () => {
    globalThis.game.modules.get('cae-e2e-fixtures').api = {
        idle,
        advanceClock,
        async remiseAZero() {
            globalThis.caeE2eEachTurn = false;
            // Un gestionnaire resté en attente (dialogue fermé sans réponse) ne bloque pas l'essai suivant.
            pending.clear();
            await restoreView();
        },
    };
});
