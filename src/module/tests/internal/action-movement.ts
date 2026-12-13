// Déplacement ajouté par une action, essayé comme le joueur : clic sur la fiche et dialogues du système.
// Contenu : celui du système seul (retrouvé par empreinte, aucun nom ni identifiant en clair) et des actions d'essai.
import { Quench } from "@ethaks/fvtt-quench";
import { MODULE_ID, MODULE_NAME } from "@src/module/constants";
import { ActorType, TurnSpeed } from "@src/declarations/cosmere-rpg/types/cosmere";
import { builtinKey } from "@src/module/movement/engine";
import { CheckActionUsabilityOptions, getAllModuleSettings, RefreshCombatantActionsWhenOptions, setAllModuleSettings, setModuleSetting, SETTINGS } from "@src/module/settings";
import { createTestCombat, getRemainingBaseActions, helperCombatant, setHelperCombat, setHelperCombatant, startTurn, teardownTestCombat, TestCombat } from "../helpers";
import { answerSystemDialogs, clickUseOnSheet, DialogKind, movementPopup, waitFor } from "../helpers/sheet";

/** Entrées de la liste intégrée présentes dans le compendium du système : empreinte de leur identifiant. */
const SYSTEM_ACTION_FULL_SPEED = 'a192d6c73cbae6e076a32e0bb33114a66ff8cdf346d9b36fe87316f5a5bba04c';
const SYSTEM_ACTION_FIVE_FEET = 'd27ab51ccd57d03b3a6f21da3f00d6fd335bcd58ad18e77b29e00109427ff1b2';

const TEST_UNKNOWN = 'cae-quench-unknown';
const TEST_FIXED = 'cae-quench-registered';
const TEST_ASK = 'cae-quench-asked';

export function registerActionMovementTestBatch(quench: Quench){
    quench.registerBatch(
        `${MODULE_ID}.internal.action-movement`,
        (context) => {
            const { describe, it, before, beforeEach, afterEach, expect } = context;

            describe("Movement added by actions (sheet click)", function(this: any) {
                this.timeout(30_000);
                let testCombat: TestCombat = {};
                let currentSettings: ReturnType<typeof getAllModuleSettings>;

                function actor(): any {
                    return helperCombatant.actor;
                }

                function budget(mode: string = 'walk'): number {
                    return (helperCombatant.getFlag(MODULE_ID, "remainingMovementFromLastAction") as any)?.[mode] ?? 0;
                }

                /** Action d'essai : coût d'une action, dépense de focus et test de compétence (deux dialogues du système). */
                async function testAction(systemId: string): Promise<any> {
                    // En V14, le système (non porté) refuse des données partielles : on part d'une action complète.
                    const base = game.release!.generation >= 14 ? (await findSystemAction(SYSTEM_ACTION_FULL_SPEED)).toObject() : {};
                    const [item] = await actor().createEmbeddedDocuments("Item", [foundry.utils.mergeObject(base, {
                        name: `Automated ${systemId}`,
                        type: "action",
                        system: {
                            id: systemId,
                            type: "basic",
                            description: { value: "<p>You move up to 30 feet.</p>" },
                            activation: {
                                type: "skill_test",
                                cost: { type: "act", value: 1 },
                                consumption: [{
                                    type: "resource",
                                    resource: "foc",
                                    value: { min: 1, max: 1 },
                                    // Comme le contenu : la ressource de l'acteur qui porte l'action.
                                    matchDocument: { steps: [{ target: "ancestor", matchBy: "document-type", documentType: "Actor", matchMode: "first" }] },
                                }],
                            },
                            skillTest: { skill: "ath" },
                        },
                    })]);
                    return item;
                }

                /** Action du compendium du système, retrouvée par l'empreinte de son identifiant. */
                async function findSystemAction(empreinte: string): Promise<any> {
                    const documents = await (game.packs!.get("cosmere-rpg.actions") as any).getDocuments();
                    const source = documents.find((i: any) => builtinKey(i.system.id) === empreinte);
                    if (!source) throw new Error(`System action not found: ${empreinte}`);
                    return source;
                }

                /** La même, copiée sur l'acteur. */
                async function systemAction(empreinte: string): Promise<any> {
                    const source = await findSystemAction(empreinte);
                    const present = actor().items.find((i: any) => i.system.id === source.system.id);
                    if (present) return present;
                    const [item] = await actor().createEmbeddedDocuments("Item", [source.toObject()]);
                    return item;
                }

                /** Clic, dialogues du système, puis attente du décompte de l'action. */
                async function use(item: any): Promise<DialogKind[]> {
                    const avant = getRemainingBaseActions();
                    await clickUseOnSheet(actor(), item);
                    const vus = await answerSystemDialogs(() => getRemainingBaseActions() < avant);
                    await waitFor(() => getRemainingBaseActions() < avant, "action counted");
                    return vus;
                }

                async function closePopup(button: 'add' | 'none', squares?: string): Promise<void> {
                    const popup = movementPopup()!;
                    if (squares !== undefined) popup.querySelector<HTMLInputElement>('input[name="squares"]')!.value = squares;
                    popup.querySelector<HTMLButtonElement>(`button[data-action="${button}"]`)!.click();
                    await waitFor(() => !movementPopup(), "popup closed");
                }

                // Les actions d'essai restent au registre jusqu'au rechargement ; aucune action réelle ne les porte.
                before(function() {
                    currentSettings = getAllModuleSettings();
                    const api = (game.modules!.get(MODULE_ID) as any).api;
                    api.registerMovement(TEST_FIXED, { distance: { feet: 35 } });
                    api.registerMovement(TEST_ASK, { distance: { feet: 20 }, ask: true });
                });

                beforeEach(async function() {
                    await setModuleSetting(SETTINGS.PULL_ACTIONS_FROM_CHAT, true);
                    await setModuleSetting(SETTINGS.CHECK_ACTION_USABILITY, CheckActionUsabilityOptions.block);
                    await setModuleSetting(SETTINGS.REFRESH_COMBATANT_ACTIONS_WHEN, RefreshCombatantActionsWhenOptions.turnStart);
                    testCombat = await createTestCombat([{ actorType: ActorType.Character, turnSpeed: TurnSpeed.Fast }]);
                    setHelperCombat(testCombat.combat!);
                    setHelperCombatant(testCombat.combat!.combatants.contents[0] as any);
                    // Sans focus, le système refuse la dépense des actions d'essai.
                    await actor().update({ "system.resources.foc.value": 2 });
                    await startTurn();
                    await waitFor(() => testCombat.combat?.combatant?.id === helperCombatant.id && getRemainingBaseActions() === 2, "turn started");
                });

                afterEach(async function() {
                    movementPopup()?.querySelector<HTMLButtonElement>('button[data-action="none"]')?.click();
                    await actor().sheet.close();
                    await teardownTestCombat(testCombat);
                    await setAllModuleSettings(currentSettings);
                });

                it("Known system action: the speed of the token movement mode", async function() {
                    const vitesse = actor().system.movement.walk.rate.value;
                    expect(vitesse).to.be.greaterThan(0);
                    await use(await systemAction(SYSTEM_ACTION_FULL_SPEED));
                    expect(budget('walk')).to.equal(vitesse);
                    expect(budget('fly')).to.equal(0);
                });

                it("Known system action in fly mode: the fly speed", async function() {
                    await actor().update({ "system.movement.fly.rate.override": 40, "system.movement.fly.rate.useOverride": true });
                    await (helperCombatant.token as any).update({ movementAction: "fly" });
                    await use(await systemAction(SYSTEM_ACTION_FULL_SPEED));
                    expect(budget('fly')).to.equal(40);
                    expect(budget('walk')).to.equal(0);
                });

                it("Known system action with a fixed distance", async function() {
                    await use(await systemAction(SYSTEM_ACTION_FIVE_FEET));
                    expect(budget('walk')).to.equal(5);
                });

                it("Unknown action whose text mentions movement: nothing", async function() {
                    const vus = await use(await testAction(TEST_UNKNOWN));
                    expect(vus).to.deep.equal(['consume', 'roll']);
                    expect(movementPopup()).to.be.null;
                    expect(budget('walk')).to.equal(0);
                });

                it("Action registered through the API: its distance, after the system dialogs", async function() {
                    const vus = await use(await testAction(TEST_FIXED));
                    expect(vus).to.deep.equal(['consume', 'roll']);
                    expect(actor().system.resources.foc.value).to.equal(1);
                    expect(budget('walk')).to.equal(35);
                });

                it("Variable distance: popup prefilled in squares, validated", async function() {
                    const vus = await use(await testAction(TEST_ASK));
                    expect(vus).to.deep.equal(['consume', 'roll', 'movement']);
                    // L'action est décomptée sans attendre la réponse.
                    expect(getRemainingBaseActions()).to.equal(1);
                    expect(budget('walk')).to.equal(0);
                    const parCase = canvas!.scene!.grid.distance;
                    expect(movementPopup()!.querySelector<HTMLInputElement>('input[name="squares"]')!.value).to.equal(String(20 / parCase));
                    await closePopup('add', '3');
                    await waitFor(() => budget('walk') > 0, "movement added");
                    expect(budget('walk')).to.equal(3 * parCase);
                });

                it("Variable distance: \"none\" adds nothing", async function() {
                    await use(await testAction(TEST_ASK));
                    await closePopup('none');
                    expect(budget('walk')).to.equal(0);
                    expect(getRemainingBaseActions()).to.equal(1);
                });

                it("Cancelled system dialog: no action counted, no popup", async function() {
                    const item = await testAction(TEST_ASK);
                    await clickUseOnSheet(actor(), item);
                    const dialogue = await waitFor(() => document.querySelector<HTMLElement>('[id$=".consume"]'), "consume dialog");
                    dialogue.querySelector<HTMLButtonElement>('button[data-action="close"]')!.click();
                    await waitFor(() => !document.querySelector('[id$=".consume"]'), "consume dialog closed");
                    await new Promise((resolve) => setTimeout(resolve, 500));
                    expect(movementPopup()).to.be.null;
                    expect(getRemainingBaseActions()).to.equal(2);
                    expect(budget('walk')).to.equal(0);
                });
            });
        },
        { displayName: `${MODULE_NAME}: Action Movement Tests` }
    );
}
