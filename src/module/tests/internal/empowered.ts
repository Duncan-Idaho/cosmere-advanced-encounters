import { Quench } from "@ethaks/fvtt-quench";
import { MODULE_ID, MODULE_NAME } from "@src/module/constants";
import { createTestCombat, helperCombatant, setHelperCombat, setHelperCombatant, startTurn, teardownTestCombat, TestCombat } from "../helpers";
import { ActorType, TurnSpeed } from "@src/declarations/cosmere-rpg/types/cosmere";
import { getAllModuleSettings, setAllModuleSettings, setModuleSetting, SETTINGS } from "@src/module/settings";
import { waitFor } from "../helpers/sheet";

const inv = (actor: any): number => actor.system.resources.inv.value;

export function registerEmpoweredTestBatch(quench: Quench){
    quench.registerBatch(
        `${MODULE_ID}.internal.empowered`,
        (context) => {
            const { describe, it, beforeEach, afterEach, expect } = context;

            describe("Empowered suite", function() {
                let testCombat: TestCombat = {};
                const currentSettings = getAllModuleSettings();

                beforeEach(async function() {
                    testCombat = await createTestCombat([{ actorType: ActorType.Character, turnSpeed: TurnSpeed.Fast }]);
                    setHelperCombat(testCombat.combat!);
                    setHelperCombatant(testCombat.combat!.combatants.contents[0] as any);
                    await setModuleSetting(SETTINGS.EMPOWERED_REFILL_INVESTITURE, true);
                    await (helperCombatant.actor as any).update({ 'system.resources.inv.value': 1 });
                });

                it("Turn start refills an Empowered character", async function() {
                    await helperCombatant.actor.toggleStatusEffect('empowered', { active: true });
                    await startTurn();
                    await waitFor(() => inv(helperCombatant.actor) === helperCombatant.actor.system.resources.inv.max.value, "investiture refilled");
                });

                it("Turn start changes nothing without Empowered", async function() {
                    await startTurn();
                    await new Promise((r) => setTimeout(r, 500));
                    expect(inv(helperCombatant.actor)).to.equal(1);
                });

                it("Setting off: nothing happens", async function() {
                    await setModuleSetting(SETTINGS.EMPOWERED_REFILL_INVESTITURE, false);
                    await helperCombatant.actor.toggleStatusEffect('empowered', { active: true });
                    await startTurn();
                    await new Promise((r) => setTimeout(r, 500));
                    expect(inv(helperCombatant.actor)).to.equal(1);
                });

                afterEach(async function() {
                    await teardownTestCombat(testCombat as TestCombat);
                    await setAllModuleSettings(currentSettings);
                });
            });
        },
        { displayName: `${MODULE_NAME}: Empowered Tests` },
    );
}
