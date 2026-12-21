import { Quench } from "@ethaks/fvtt-quench";
import { MODULE_ID, MODULE_NAME } from "@src/module/constants";
import { createTestCombat, endTurn, helperCombatant, setHelperCombat, setHelperCombatant, startTurn, teardownTestCombat, TestCombat } from "../helpers";
import { ActorType, TurnSpeed } from "@src/declarations/cosmere-rpg/types/cosmere";
import { getAllModuleSettings, setAllModuleSettings, setModuleSetting, SETTINGS } from "@src/module/settings";
import { waitFor } from "../helpers/sheet";

const effectData = (name: string) => ({ _id: foundry.utils.randomID(), name, statuses: ['afflicted'], img: 'icons/svg/aura.svg' });

export function registerAfflictedTestBatch(quench: Quench){
    quench.registerBatch(
        `${MODULE_ID}.internal.afflicted`,
        (context) => {
            const { describe, it, beforeEach, afterEach, expect } = context;

            describe("Afflicted suite", function(this: any) {
                this.timeout(20_000);
                let testCombat: TestCombat = {};
                const currentSettings = getAllModuleSettings();
                const damageCards = () => (game as any).messages.contents.filter((m: any) =>
                    m.speaker?.actor === helperCombatant.actor.id && m.rolls?.some((r: any) => r.isDamage));
                const reminders = () => (game as any).messages.contents.filter((m: any) =>
                    !m.rolls?.length && m.content?.includes(helperCombatant.actor.name) && m.content?.includes('Afflicted'));

                beforeEach(async function() {
                    testCombat = await createTestCombat([{ actorType: ActorType.Character, turnSpeed: TurnSpeed.Fast }]);
                    setHelperCombat(testCombat.combat!);
                    setHelperCombatant(testCombat.combat!.combatants.contents[0] as any);
                    await setModuleSetting(SETTINGS.AFFLICTED_DAMAGE, true);
                    await startTurn();
                });

                it("End of turn rolls the damage of an Afflicted effect", async function() {
                    await helperCombatant.actor.createEmbeddedDocuments('ActiveEffect', [effectData('Afflicted [1d4 vital]')]);
                    await endTurn();
                    await waitFor(() => damageCards().length === 1, "one damage card");
                    expect(damageCards()[0].rolls[0].damageType).to.equal('vital');
                });

                it("The damage is applied, with the system's damage-taken card", async function() {
                    const actor = helperCombatant.actor as any;
                    await actor.update({ 'system.resources.hea.value': 20 });
                    const before = actor.system.resources.hea.value;
                    await actor.createEmbeddedDocuments('ActiveEffect', [effectData('Afflicted [3 vital]')]);
                    await endTurn();
                    await waitFor(() => actor.system.resources.hea.value === before - 3, "health reduced by 3");
                    expect((game as any).messages.contents.some((m: any) => m.getFlag('cosmere-rpg', 'taken'))).to.equal(true);
                });

                it("Two Afflicted effects roll separately", async function() {
                    await helperCombatant.actor.createEmbeddedDocuments('ActiveEffect', [effectData('Afflicted [1d4 vital]'), effectData('Afflicted [1d6 energy]')]);
                    await endTurn();
                    await waitFor(() => damageCards().length === 2, "two damage cards");
                });

                it("An unreadable effect only posts a reminder", async function() {
                    await helperCombatant.actor.createEmbeddedDocuments('ActiveEffect', [effectData('Afflicted')]);
                    await endTurn();
                    await waitFor(() => reminders().length === 1, "a reminder");
                    expect(damageCards()).to.have.length(0);
                });

                it("Setting off: nothing happens", async function() {
                    await setModuleSetting(SETTINGS.AFFLICTED_DAMAGE, false);
                    await helperCombatant.actor.createEmbeddedDocuments('ActiveEffect', [effectData('Afflicted [1d4 vital]')]);
                    await endTurn();
                    await new Promise((r) => setTimeout(r, 800));
                    expect(damageCards()).to.have.length(0);
                });

                afterEach(async function() {
                    await teardownTestCombat(testCombat as TestCombat);
                    await setAllModuleSettings(currentSettings);
                });
            });
        },
        { displayName: `${MODULE_NAME}: Afflicted Tests` },
    );
}
