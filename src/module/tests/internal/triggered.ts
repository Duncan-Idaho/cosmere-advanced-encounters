// Actions déclenchées par une autre (événement `use-item` du système), sur des actions d'essai sans dialogue.
import { Quench } from "@ethaks/fvtt-quench";
import { MODULE_ID, MODULE_NAME } from "@src/module/constants";
import { ActorType, AdversaryRole, TurnSpeed } from "@src/declarations/cosmere-rpg/types/cosmere";
import { CheckActionUsabilityOptions, getAllModuleSettings, setAllModuleSettings, setModuleSetting, SETTINGS } from "@src/module/settings";
import { createTestCombat, teardownTestCombat, TestCombat } from "../helpers";
import { clickUseOnSheet, waitFor } from "../helpers/sheet";

const PROBE = 'cae-quench.triggered';

export function registerTriggeredTestBatch(quench: Quench){
    quench.registerBatch(
        `${MODULE_ID}.internal.triggered`,
        (context) => {
            const { describe, it, before, beforeEach, afterEach, expect } = context;

            describe("Triggered actions (sheet click)", function(this: any) {
                this.timeout(30_000);
                let testCombat: TestCombat = {};
                let currentSettings: ReturnType<typeof getAllModuleSettings>;
                /** `triggered` vu par un modificateur de coût, par nom d'objet. */
                const seen = new Map<string, boolean>();

                const actorOf = (i: number) => testCombat.actors![i] as any;
                const combatantsOf = (i: number) => testCombat.combat!.getCombatantsByActor(actorOf(i)) as any[];
                const costs = (combatant: any, flag: string): number[] => (combatant.getFlag(MODULE_ID, flag) ?? []).map((a: any) => a.cost);
                const used = (i: number) => costs(combatantsOf(i)[0], "actionsUsed").sort();

                /** Action d'essai, qui en déclenche une autre du même acteur (`'self'` : elle-même). */
                async function action(actor: any, name: string, type: string, value: number | null, target?: any): Promise<any> {
                    const [item] = await actor.createEmbeddedDocuments("Item", [{
                        name,
                        type: "action",
                        system: { id: name, type: "basic", activation: { type: "utility", cost: { type, value } } },
                    }]);
                    if(target){
                        const id = foundry.utils.randomID();
                        const step = target === "self"
                            ? { target: "self", matchBy: "name", reference: null, matchMode: "first" }
                            : { target: "sibling", matchBy: "name", reference: target.uuid, matchMode: "first" };
                        await item.update({ [`system.events.${id}`]: {
                            id, event: "use", order: 0, description: "",
                            handler: { type: "use-item", matchDocument: { steps: [step] }, fastForward: true },
                        } });
                    }
                    return item;
                }

                const use = (i: number, item: any) => clickUseOnSheet(actorOf(i), item);
                /** Laisse passer une inscription de trop. */
                const settle = () => new Promise((resolve) => setTimeout(resolve, 1500));

                before(function() {
                    currentSettings = getAllModuleSettings();
                    (game.modules!.get(MODULE_ID) as any).api.registerActionCost(PROBE, ({ item, triggered }: any) => {
                        seen.set(item.name, triggered);
                        return item.name === "raised" && triggered ? { value: 1 } : undefined;
                    });
                });

                beforeEach(async function() {
                    seen.clear();
                    await setModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT, true);
                    await setModuleSetting(SETTINGS.CHECK_ACTION_USABILITY, CheckActionUsabilityOptions.block);
                    testCombat = await createTestCombat([
                        { actorType: ActorType.Character, turnSpeed: TurnSpeed.Slow },
                        { actorType: ActorType.Adversary, adversaryRole: AdversaryRole.Boss },
                    ]);
                    const combatant = combatantsOf(0)[0];
                    await testCombat.combat!.setCurrentTurnFromCombatant(combatant);
                    await waitFor(() => testCombat.combat?.combatant?.id === combatant.id
                        && (combatant.getFlag(MODULE_ID, "actionsAvailableGroups") as any[])?.[0]?.remaining === 3, "turn started");
                });

                afterEach(async function() {
                    for(const actor of testCombat.actors ?? []) await (actor as any).sheet.close();
                    await teardownTestCombat(testCombat);
                    await setAllModuleSettings(currentSettings);
                });

                it("A triggered action costs nothing, and modules know it is triggered", async function() {
                    const strike = await action(actorOf(0), "strike", "act", 1);
                    const root = await action(actorOf(0), "root", "act", 2, strike);
                    await use(0, root);
                    await waitFor(() => used(0).length === 2, "both listed");
                    expect(used(0)).to.deep.equal([0, 2]);
                    expect(seen.get("root")).to.equal(false);
                    expect(seen.get("strike")).to.equal(true);
                });

                it("A module can still change the cost of a triggered action", async function() {
                    const raised = await action(actorOf(0), "raised", "act", 2);
                    await use(0, await action(actorOf(0), "root", "act", 1, raised));
                    await waitFor(() => used(0).length === 2, "both listed");
                    expect(used(0)).to.deep.equal([1, 1]);
                });

                it("A reaction that triggers: one reaction and no action", async function() {
                    const strike = await action(actorOf(0), "strike", "act", 1);
                    await use(0, await action(actorOf(0), "root", "rea", null, strike));
                    await waitFor(() => used(0).length === 1, "triggered listed");
                    expect(used(0)).to.deep.equal([0]);
                    expect(costs(combatantsOf(0)[0], "reactionsUsed")).to.deep.equal([1]);
                });

                it("Two uses close together do not mix", async function() {
                    const strike = await action(actorOf(0), "strike", "act", 1);
                    const first = await action(actorOf(0), "first", "act", 1, strike);
                    const second = await action(actorOf(0), "second", "act", 2, strike);
                    await use(0, first);
                    await use(0, second);
                    await waitFor(() => used(0).length === 4, "four listed");
                    await settle();
                    expect(used(0)).to.deep.equal([0, 0, 1, 2]);
                });

                it("An action that calls itself is listed once", async function() {
                    await use(0, await action(actorOf(0), "loop", "act", 1, "self"));
                    await waitFor(() => used(0).length > 0, "listed");
                    await settle();
                    // Le rappel a bien eu lieu.
                    expect(seen.get("loop")).to.equal(true);
                    expect(used(0)).to.deep.equal([1]);
                });

                it("A boss out of turn is asked once which turn to use", async function() {
                    await actorOf(1).update({ "system.resources.foc.value": 0 });
                    const strike = await action(actorOf(1), "strike", "act", 1);
                    await use(1, await action(actorOf(1), "root", "act", 1, strike));
                    const prompts = () => [...document.querySelectorAll<HTMLButtonElement>('dialog button[data-action="slow"]')];
                    (await waitFor(() => prompts()[0], "turn prompt")).click();
                    const slow = combatantsOf(1).find((c) => c.turnSpeed === TurnSpeed.Slow);
                    await waitFor(() => costs(slow, "actionsUsed").length === 2, "both on the chosen turn");
                    await settle();
                    expect(costs(slow, "actionsUsed")).to.deep.equal([1, 0]);
                    expect(prompts().length).to.equal(0);
                });
            });
        },
        { displayName: `${MODULE_NAME}: Triggered Action Tests` }
    );
}
