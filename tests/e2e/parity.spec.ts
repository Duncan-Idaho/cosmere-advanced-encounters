// Côte à côte avec la 1.3.1.20, dernière version sans le socle : les mêmes gestes, le même relevé après chacun, pour
// Surprised, Afflicted, Empowered et les autres états qui touchent aux tours, boss compris. Le relevé de référence
// (`parity.json`) est écrit en jouant la 1.3.1.20 publiée : `npm run test:e2e:baseline`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { BASELINE, MARK, MODULE_ID, PLAYER } from './constants';
import { expect, test } from './fixtures';
import { settled } from './foundry';

const REFERENCE = 'tests/e2e/parity.json';

type Who = 'pj' | 'pnj' | 'boss';
type Step =
    | { do: 'start' | 'round' }
    /** Finit le tour en cours. `click` : le joueur, à la souris. */
    | { do: 'end'; click?: boolean }
    /** Prend le tour ; pour un boss, la ligne de cette vitesse. */
    | { do: 'turn'; who: Who; line?: 'fast' | 'slow'; click?: boolean }
    | { do: 'state'; who: Who; status: string; active?: boolean };

interface Scenario {
    name: string;
    settings?: Record<string, unknown>;
    /** États posés avant le lancement. */
    before?: Partial<Record<Who, string[]>>;
    /** Tour rapide choisi avant le lancement. */
    fast?: Who[];
    steps: Step[];
}

const turn = (who: Who, line?: 'fast' | 'slow'): Step => ({ do: 'turn', who, line });
const state = (who: Who, status: string, active = true): Step => ({ do: 'state', who, status, active });
const START: Step = { do: 'start' };
const END: Step = { do: 'end' };
const ROUND: Step = { do: 'round' };
const everyone = (...statuses: string[]) => ({ pj: statuses, pnj: statuses, boss: statuses });
/** Deux rounds où chacun joue ; un tour fini de chaque façon : bouton, tour suivant, round suivant. */
const TWO_ROUNDS = [START, turn('pj'), END, turn('boss', 'fast'), turn('pnj'), turn('boss', 'slow'), ROUND, turn('boss', 'fast'), turn('boss', 'slow'), turn('pj'), END, turn('pnj'), ROUND];
/**
 * La même chose, sans qu'un Surprised prenne le tour d'un autre Surprised : la 1.3.1.20 confondait leurs effets (le système
 * donne le même identifiant à une même condition), et le second n'était ni pénalisé ni libéré. Corrigé par le passage au
 * socle : voir « deux Surprised qui se suivent » dans `surprised.spec.ts`.
 */
const APART = [START, turn('pj'), END, turn('boss', 'fast'), END, turn('pnj'), END, turn('boss', 'slow'), ROUND, turn('boss', 'fast'), turn('boss', 'slow'), turn('pj'), END, turn('pnj'), ROUND];

const SCENARIOS: Scenario[] = [
    ...['turnStart', 'roundStart', 'onlyManual'].map((when) => ({
        name: `Surprised avant la rencontre (${when})`,
        settings: { refreshCombatantActionsWhen: when },
        before: everyone('surprised'),
        fast: ['pj', 'pnj'] as Who[],
        steps: APART,
    })),
    ...(['stunned', 'disoriented', 'unconscious'] as const).map((status) => ({
        name: `${status} avant la rencontre`,
        before: everyone(status),
        fast: ['pj'] as Who[],
        steps: TWO_ROUNDS,
    })),
    { name: 'Stunned et Surprised ensemble', before: everyone('stunned', 'surprised'), steps: APART },
    { name: 'Disoriented et Surprised ensemble', before: everyone('disoriented', 'surprised'), steps: APART },
    {
        name: 'Surprised reçu pendant son tour',
        steps: [START, turn('pj'), state('pj', 'surprised'), END, turn('boss', 'fast'), state('boss', 'surprised'), turn('boss', 'slow'), END, ROUND, turn('pj'), END, turn('boss', 'fast'), END, turn('boss', 'slow'), ROUND, turn('pj')],
    },
    {
        name: 'états posés et retirés à la main, entre les tours et pendant',
        steps: [START, state('pj', 'surprised'), state('pj', 'surprised', false), turn('pj'), state('pj', 'stunned'), state('pj', 'disoriented'), state('pj', 'stunned', false), state('pj', 'disoriented', false), END, state('boss', 'stunned'), turn('boss', 'slow'), state('boss', 'stunned', false), turn('boss', 'fast'), ROUND, turn('pj')],
    },
    {
        name: 'réglage des états désactivé',
        settings: { conditionsApplyToActions: false },
        before: everyone('stunned', 'disoriented'),
        fast: ['pj'],
        steps: TWO_ROUNDS,
    },
    ...['fast', 'slow', 'both'].map((when) => ({
        name: `Afflicted, tours d'un boss : ${when}`,
        settings: { afflictedBossTurns: when },
        before: everyone('afflicted'),
        steps: TWO_ROUNDS,
    })),
    {
        name: 'Afflicted jusqu’à la fin de la santé, avec Surprised',
        before: { pj: ['afflicted', 'surprised'], boss: ['afflicted', 'surprised'] },
        steps: [...APART, turn('pj'), END, turn('boss', 'slow'), END],
    },
    { name: 'Empowered avant la rencontre', before: everyone('empowered'), steps: TWO_ROUNDS },
    {
        name: 'Empowered reçu pendant la rencontre',
        steps: [START, turn('pj'), state('pj', 'empowered'), state('boss', 'empowered'), END, turn('boss', 'fast'), END, turn('boss', 'slow'), ROUND, turn('pj'), turn('boss', 'slow')],
    },
];

/** Le joueur prend et finit lui-même le tour de son personnage, à la souris, à chacun des deux rounds. */
const PLAYER_ROUND: Step[] = [{ do: 'turn', who: 'pj', click: true }, { do: 'end', click: true }];
const PLAYED: Step[] = [START, turn('boss', 'fast'), END, ...PLAYER_ROUND, turn('boss', 'slow'), ROUND, ...PLAYER_ROUND, turn('pnj'), ROUND, ...PLAYER_ROUND];
SCENARIOS.push(
    ...['afflicted', 'empowered', 'surprised'].map((status) => ({ name: `${status}, tour du joueur à la souris`, before: everyone(status), steps: PLAYED })),
    {
        name: 'Afflicted et Empowered reçus pendant le tour du joueur à la souris',
        steps: [START, PLAYER_ROUND[0]!, state('pj', 'afflicted'), state('pj', 'empowered'), PLAYER_ROUND[1]!, ROUND, ...PLAYER_ROUND],
    },
);

/** Trois personnages neufs, une rencontre pas encore lancée. */
const prepare = (gm: Page, { before = {}, fast = [] }: Scenario) =>
    gm.evaluate(
        async ({ before, fast, mark, playerName }) => {
            const g = game as any;
            const ownership = { default: 0, [g.users.getName(playerName).id]: 3 };
            const win = globalThis as any;
            const scene = g.scenes.active;
            const seats: Record<string, any> = {};
            const kinds: Record<string, any> = { pj: { type: 'character' }, pnj: { type: 'adversary' }, boss: { type: 'adversary', system: { role: 'boss' } } };
            const combat = await win.Combat.create({ scene: scene.id, active: true, flags: mark });
            for (const [index, [who, data]] of Object.entries(kinds).entries()) {
                const actor = await win.Actor.create({ name: `Parité ${who}`, ...data, ...(who === 'pj' ? { ownership } : {}), flags: mark });
                await actor.update({
                    'system.resources.hea.max': { override: 30, useOverride: true },
                    'system.resources.inv.max': { override: 5, useOverride: true },
                });
                await actor.update({ 'system.resources.hea.value': 30, 'system.resources.inv.value': 1 });
                const prototype = await actor.getTokenDocument({ x: 300 + 200 * index, y: 300, actorLink: true }, { parent: scene });
                const [token] = await scene.createEmbeddedDocuments('Token', [{ ...prototype.toObject(), flags: mark }]);
                await combat.createEmbeddedDocuments('Combatant', [{ tokenId: token.id, sceneId: scene.id, actorId: actor.id }]);
                seats[who] = actor;
            }
            const until = Date.now() + 10_000;
            while (combat.combatants.size < 4 || [...combat.combatants].some((c: any) => c.isBoss && !c.linkedCombatantIds)) {
                if (Date.now() > until) throw new Error('le boss n’a pas ses deux lignes');
                await new Promise((resolve) => setTimeout(resolve, 20));
            }
            for (const [who, statuses] of Object.entries(before)) await win.caeStates(seats[who], statuses);
            for (const who of fast) await [...combat.combatants].find((c: any) => c.actor === seats[who]).setTurnSpeed('fast');
        },
        { before: before as Record<string, string[]>, fast: fast as string[], mark: MARK, playerName: PLAYER },
    );

/** Un état posé comme à la main ; Afflicted porte un montant fixe dans son nom. */
const installStates = (gm: Page) =>
    gm.evaluate((mark) => {
        (globalThis as any).caeStates = async (actor: any, statuses: string[]) => {
            for (const status of statuses) {
                if (status !== 'afflicted') await actor.toggleStatusEffect(status, { active: true });
                else {
                    await actor.createEmbeddedDocuments('ActiveEffect', [
                        // Le système exige un identifiant d'un effet à un seul état.
                        { _id: (globalThis as any).foundry.utils.randomID(), name: 'Afflicted [4 vital]', img: 'icons/svg/aura.svg', statuses: ['afflicted'], flags: mark },
                    ]);
                }
            }
        };
    }, MARK);

const play = (gm: Page, step: Step) =>
    gm.evaluate(async (step: any) => {
        const { combat } = game as any;
        const lines = [...combat.combatants].filter((c: any) => c.actor.name === `Parité ${step.who}`);
        switch (step.do) {
            case 'start':
                return void (await combat.startCombat());
            case 'end':
                return void (await combat.nextTurn());
            case 'round':
                return void (await combat.nextRound());
            case 'turn': {
                const combatant = lines.find((c: any) => !step.line || c.turnSpeed === step.line);
                await combatant.markActivated();
                return void (await combat.setCurrentTurnFromCombatant(combatant));
            }
            case 'state':
                return void (step.active ? await (globalThis as any).caeStates(lines[0].actor, [step.status]) : await lines[0].actor.toggleStatusEffect(step.status, { active: false }));
        }
    }, step);

/** Tout ce que la table voit : tours, actions, réactions, états, santé et investiture. */
const look = (gm: Page) =>
    gm.evaluate((moduleId) => {
        const { combat } = game as any;
        const lines = [...combat.combatants]
            .map((c: any) => {
                const left = (flag: string) => c.getFlag(moduleId, flag)?.[0]?.remaining;
                const { hea, inv } = c.actor.system.resources;
                return [
                    c.actor.name.replace('Parité ', ''),
                    c.turnSpeed,
                    c.activated ? 'joué' : 'à jouer',
                    `${left('actionsAvailableGroups')}a ${left('reactionsAvailable')}r`,
                    `santé ${hea.value}`,
                    `inv ${inv.value}`,
                    [...c.actor.statuses].sort().join('+') || 'rien',
                ].join(', ');
            })
            .sort();
        const now = combat.combatant ? `${combat.combatant.actor.name.replace('Parité ', '')} ${combat.combatant.turnSpeed}` : 'personne';
        return [`round ${combat.round}, tour : ${now}`, ...lines];
    }, MODULE_ID);

/** Le geste du joueur dans son suivi de combat. */
async function click(gm: Page, player: Page, step: Step): Promise<void> {
    const id = await gm.evaluate(() => [...(game as any).combat.combatants].find((c: any) => c.actor.name === 'Parité pj').id as string);
    const row = player.locator(`#combat li.combatant[data-combatant-id="${id}"]`);
    if (!(await row.isVisible())) await player.locator('#sidebar [data-tab="combat"]').first().click();
    const current = () => gm.evaluate(() => ((game as any).combat.combatant?.id ?? null) as string | null);
    if (step.do === 'turn') await row.locator('[data-action="activateCombatant"]').click();
    else await player.locator('#combat button[data-action="nextTurn"]').click();
    await expect.poll(current).toBe(step.do === 'turn' ? id : null);
}

const nameOf = (step: any) => [step.click ? 'joueur :' : '', step.do, step.who, step.line, step.status, step.active === false ? 'retiré' : ''].filter(Boolean).join(' ');

test.describe('mêmes tours qu’en 1.3.1.20', () => {
    const reference: Record<string, Record<string, string[]>> = existsSync(REFERENCE) ? JSON.parse(readFileSync(REFERENCE, 'utf8')) : {};
    const defaults = { refreshCombatantActionsWhen: 'turnStart', conditionsApplyToActions: true, afflictedBossTurns: 'slow' };

    /** Le réglage des tours d'un boss est passé au socle. */
    const apply = (gm: Page, settings: Record<string, unknown>) =>
        gm.evaluate(
            async ({ settings, moduleId }) => {
                const g = game as any;
                for (const [key, value] of Object.entries(settings)) {
                    const scope = key === 'afflictedBossTurns' && g.modules.get('cosmere-enhanced-system')?.active ? 'cosmere-enhanced-system' : moduleId;
                    await g.settings.set(scope, key, value);
                }
            },
            { settings, moduleId: MODULE_ID },
        );

    for (const scenario of SCENARIOS) {
        test(scenario.name, async ({ gmSession, playerSession }) => {
            const player = playerSession.page;
            const gm = gmSession.page;
            await apply(gm, { ...defaults, ...scenario.settings });
            try {
                await installStates(gm);
                await prepare(gm, scenario);
                const seen: Record<string, string[]> = {};
                for (const [index, step] of scenario.steps.entries()) {
                    if ('click' in step && step.click) await click(gm, player, step);
                    else await play(gm, step);
                    await settled(gm, player);
                    await settled(gm);
                    const lines = await look(gm);
                    // Au lancement, la 1.3.1.20 perdait parfois une écriture sur les lignes du boss (deux en même temps) : ce qu'un
                    // état lui prend n'apparaissait qu'à son tour. Ces lignes sont comparées dès le geste suivant.
                    const skipped = step.do === 'start';
                    seen[`${index + 1}. ${nameOf(step)}`] = skipped ? lines.filter((line) => !line.startsWith('boss')) : lines;
                }
                if (BASELINE) {
                    reference[scenario.name] = seen;
                    writeFileSync(REFERENCE, `${JSON.stringify(reference, null, 1)}\n`);
                    return;
                }
                expect(reference[scenario.name], 'relevé de la 1.3.1.20 absent : npm run test:e2e:baseline').toBeTruthy();
                expect(seen).toEqual(reference[scenario.name]);
            } finally {
                await apply(gm, defaults);
            }
        });
    }
});
