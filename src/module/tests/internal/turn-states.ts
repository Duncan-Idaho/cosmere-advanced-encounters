import { Quench } from "@ethaks/fvtt-quench";
import { MODULE_ID, MODULE_NAME } from "@src/module/constants";
import { actVals, createTestCombat, helperCombatant, setHelperCombat, setHelperCombatant, startTurn, teardownTestCombat, TestCombat } from "../helpers";
import { ActorType, Status, TurnSpeed } from "@src/declarations/cosmere-rpg/types/cosmere";
import { CheckActionUsabilityOptions, getAllModuleSettings, setAllModuleSettings, setModuleSetting, SETTINGS } from "@src/module/settings";
import { waitFor } from "../helpers/sheet";

export function registerTurnStatesTestBatch(quench: Quench){
    quench.registerBatch(
        `${MODULE_ID}.internal.turn-states`,
        (context) => {
            const { describe, it, beforeEach, afterEach, expect } = context;

            describe("Turn states suite", function() {
                let testCombat: TestCombat = {};
                const currentSettings = getAllModuleSettings();

                beforeEach(async function() {
                    testCombat = await createTestCombat([{ actorType: ActorType.Character, turnSpeed: TurnSpeed.Fast }]);
                    setHelperCombat(testCombat.combat!);
                    setHelperCombatant(testCombat.combat!.combatants.contents[0] as any);
                    await setModuleSetting(SETTINGS.CONDITIONS_APPLY_TO_ACTIONS, true);
                    await setModuleSetting(SETTINGS.CHECK_ACTION_USABILITY, CheckActionUsabilityOptions.warn);
                    expect(helperCombatant.turnSpeed).to.equal(TurnSpeed.Fast);
                });

                for (const status of [Status.Surprised, Status.Unconscious]) {
                    it(`${status} before playing: slow turn`, async function() {
                        await helperCombatant.actor.toggleStatusEffect(status, { active: true });
                        await waitFor(() => helperCombatant.turnSpeed === TurnSpeed.Slow, "slow turn");
                        // Three actions again, not the two of a fast turn
                        await waitFor(() => actVals()[0] === 3, "three base actions");
                    });
                }

                it("Surprised after playing: the turn stays fast", async function() {
                    await startTurn();
                    await helperCombatant.actor.toggleStatusEffect(Status.Surprised, { active: true });
                    await new Promise((r) => setTimeout(r, 600));
                    expect(helperCombatant.turnSpeed).to.equal(TurnSpeed.Fast);
                });

                it("Choosing a fast turn while Unconscious: warned, refused only in block mode", async function() {
                    await helperCombatant.actor.toggleStatusEffect(Status.Unconscious, { active: true });
                    await waitFor(() => helperCombatant.turnSpeed === TurnSpeed.Slow, "slow turn");
                    await setModuleSetting(SETTINGS.CHECK_ACTION_USABILITY, CheckActionUsabilityOptions.block);
                    await helperCombatant.toggleTurnSpeed();
                    expect(helperCombatant.turnSpeed).to.equal(TurnSpeed.Slow);
                    await setModuleSetting(SETTINGS.CHECK_ACTION_USABILITY, CheckActionUsabilityOptions.warn);
                    await helperCombatant.toggleTurnSpeed();
                    await waitFor(() => helperCombatant.turnSpeed === TurnSpeed.Fast, "fast turn allowed");
                });

                it("Stunned and Surprised together: two actions less, not three", async function() {
                    await helperCombatant.setTurnSpeed(TurnSpeed.Slow);
                    await helperCombatant.actor.toggleStatusEffect(Status.Stunned, { active: true });
                    await helperCombatant.actor.toggleStatusEffect(Status.Surprised, { active: true });
                    await startTurn();
                    await waitFor(() => actVals()[0] === 1 && actVals()[1] === 0, "one action, no reaction");
                });

                afterEach(async function() {
                    await teardownTestCombat(testCombat as TestCombat);
                    await setAllModuleSettings(currentSettings);
                });
            });
        },
        { displayName: `${MODULE_NAME}: Turn States Tests` },
    );
}
