// Groupes d'actions réservées et coût effectif, par l'API ouverte aux autres modules ; usage par clic sur la fiche.
import { Quench } from "@ethaks/fvtt-quench";
import { MODULE_ID, MODULE_NAME } from "@src/module/constants";
import { ActorType, TurnSpeed } from "@src/declarations/cosmere-rpg/types/cosmere";
import { CheckActionUsabilityOptions, getAllModuleSettings, RefreshCombatantActionsWhenOptions, setAllModuleSettings, setModuleSetting, SETTINGS } from "@src/module/settings";
import { createTestCombat, endTurn, getRemainingBaseActions, helperCombatant, setHelperCombat, setHelperCombatant, startTurn, teardownTestCombat, TestCombat } from "../helpers";
import { clickUseOnSheet, waitFor } from "../helpers/sheet";
import { builtinKey } from "@src/module/movement/engine";

const FILTER = 'cae-quench.reserved';
const TEST_RESERVED = 'cae-quench-reserved';
const TEST_OTHER = 'cae-quench-other';
const TEST_FREE = 'cae-quench-free';
/** Action du système servant de modèle en V14 (empreinte de son identifiant). */
const SYSTEM_ACTION = 'a192d6c73cbae6e076a32e0bb33114a66ff8cdf346d9b36fe87316f5a5bba04c';

export function registerActionRulesTestBatch(quench: Quench){
    quench.registerBatch(
        `${MODULE_ID}.internal.action-rules`,
        (context) => {
            const { describe, it, before, beforeEach, afterEach, expect } = context;

            describe("Reserved actions and action cost (sheet click)", function(this: any) {
                this.timeout(30_000);
                let testCombat: TestCombat = {};
                let currentSettings: ReturnType<typeof getAllModuleSettings>;
                const api = () => (game.modules!.get(MODULE_ID) as any).api;
                /** Les groupes, relus dans les données enregistrées. */
                const saved = () => (helperCombatant.getFlag(MODULE_ID, "actionsAvailableGroups") as any[])
                    .map(({ name, remaining, filter }) => ({ name, remaining, filter }));
                const usedCount = () => (helperCombatant.getFlag(MODULE_ID, "actionsUsed") as any[]).length;

                /** Action d'essai : une action, sans dialogue du système. */
                async function use(systemId: string): Promise<void> {
                    const actor = helperCombatant.actor as any;
                    let base = {};
                    // En V14, le système (non porté) refuse des données partielles : on part d'une action complète.
                    if(game.release!.generation >= 14){
                        const documents = await (game.packs!.get("cosmere-rpg.actions") as any).getDocuments();
                        base = documents.find((i: any) => builtinKey(i.system.id) === SYSTEM_ACTION).toObject();
                    }
                    const [item] = await actor.createEmbeddedDocuments("Item", [foundry.utils.mergeObject(base, {
                        name: `Automated ${systemId}`,
                        type: "action",
                        system: { id: systemId, type: "basic", activation: { type: "utility", cost: { type: "act", value: 1 } } },
                    })]);
                    const avant = usedCount();
                    await clickUseOnSheet(actor, item);
                    await waitFor(() => usedCount() > avant, "action counted");
                }

                before(function() {
                    currentSettings = getAllModuleSettings();
                    api().registerActionFilter(FILTER, ({ item }: any) => item.system.id === TEST_RESERVED);
                    api().registerActionCost(FILTER, ({ item }: any) => item.system.id === TEST_FREE ? { value: 0 } : undefined);
                });

                beforeEach(async function() {
                    await setModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT, true);
                    await setModuleSetting(SETTINGS.CHECK_ACTION_USABILITY, CheckActionUsabilityOptions.block);
                    await setModuleSetting(SETTINGS.REFRESH_COMBATANT_ACTIONS_WHEN, RefreshCombatantActionsWhenOptions.turnStart);
                    testCombat = await createTestCombat([{ actorType: ActorType.Character, turnSpeed: TurnSpeed.Fast }]);
                    setHelperCombat(testCombat.combat!);
                    setHelperCombatant(testCombat.combat!.combatants.contents[0] as any);
                    await startTurn();
                    await waitFor(() => testCombat.combat?.combatant?.id === helperCombatant.id && getRemainingBaseActions() === 2, "turn started");
                });

                afterEach(async function() {
                    await (helperCombatant.actor as any).sheet.close();
                    await teardownTestCombat(testCombat);
                    await setAllModuleSettings(currentSettings);
                });

                it("A matching action uses the reserved group, another the base group", async function() {
                    await api().addActionGroup(helperCombatant, { name: "reserved", count: 1, filter: FILTER });
                    await use(TEST_OTHER);
                    expect(saved()).to.deep.equal([{ name: "base", remaining: 1, filter: undefined }, { name: "reserved", remaining: 1, filter: FILTER }]);
                    await use(TEST_RESERVED);
                    expect(saved()).to.deep.equal([{ name: "base", remaining: 1, filter: undefined }, { name: "reserved", remaining: 0, filter: FILTER }]);
                });

                it("The reserved group ends when the next turn starts", async function() {
                    await api().addActionGroup(helperCombatant, { name: "reserved", count: 1, filter: FILTER });
                    await endTurn();
                    await startTurn();
                    await waitFor(() => saved().length === 1, "reserved group removed");
                });

                it("An unknown filter keeps the group closed", async function() {
                    await helperCombatant.setFlag(MODULE_ID, "actionsAvailableGroups", [
                        { max: 2, remaining: 2, used: 0, name: "base" },
                        { max: 1, remaining: 1, used: 0, name: "lost", filter: "missing-module.filter" },
                    ] as any);
                    await use(TEST_RESERVED);
                    expect(saved().map((g) => g.remaining)).to.deep.equal([1, 1]);
                });

                it("A cost of 0 uses nothing, even without actions left", async function() {
                    await use(TEST_OTHER);
                    await use(TEST_OTHER);
                    expect(getRemainingBaseActions()).to.equal(0);
                    await use(TEST_FREE);
                    expect(getRemainingBaseActions()).to.equal(0);
                    expect((helperCombatant.getFlag(MODULE_ID, "actionsUsed") as any[]).map((a) => a.cost)).to.deep.equal([1, 1, 0]);
                });

                it("useReaction takes the ordinary reaction under its name, and it can be restored", async function() {
                    expect(api().getRemainingReactions(helperCombatant)).to.equal(1);
                    expect(await api().useReaction(helperCombatant, { name: "Quench reaction" })).to.equal(true);
                    const used = helperCombatant.getFlag(MODULE_ID, "reactionsUsed") as any[];
                    expect(used.map((r) => r.name)).to.deep.equal(["Quench reaction"]);
                    expect(api().getRemainingReactions(helperCombatant)).to.equal(0);
                    await helperCombatant.removeReaction(helperCombatant.reactionsUsed[0]!);
                    expect(api().getRemainingReactions(helperCombatant)).to.equal(1);
                });

                it("useReaction leaves a reserved reaction alone", async function() {
                    await api().addActionGroup(helperCombatant, { name: "reserved", count: 1, filter: FILTER, type: "rea" });
                    await api().useReaction(helperCombatant, { name: "first" });
                    expect(await api().useReaction(helperCombatant, { name: "second" })).to.equal(false);
                    expect(api().getRemainingReactions(helperCombatant)).to.equal(0);
                    expect((helperCombatant.getFlag(MODULE_ID, "reactionsAvailable") as any[]).map((g) => g.remaining)).to.deep.equal([0, 1]);
                });

                it("useReaction writes nothing without a count or with the setting off", async function() {
                    await setModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT, false);
                    expect(await api().useReaction(helperCombatant, { name: "off" })).to.equal(false);
                    expect(api().getRemainingReactions(helperCombatant)).to.equal(1);
                    await setModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT, true);
                    await helperCombatant.setFlag(MODULE_ID, "reactionsAvailable", [] as any);
                    await waitFor(() => api().getRemainingReactions(helperCombatant) === null, "no count");
                    expect(await api().useReaction(helperCombatant, { name: "none" })).to.equal(false);
                    expect(helperCombatant.getFlag(MODULE_ID, "reactionsUsed")).to.deep.equal([]);
                });

                it("addActionGroup rejects an unknown filter", async function() {
                    let message = "";
                    await api().addActionGroup(helperCombatant, { name: "reserved", count: 1, filter: "missing" }).catch((e: Error) => { message = e.message; });
                    expect(message).to.contain("unknown filter");
                    expect(saved().length).to.equal(1);
                });
            });
        },
        { displayName: `${MODULE_NAME}: Action Rules Tests` }
    );
}
