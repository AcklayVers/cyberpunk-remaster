import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

for (const mode of ["cyber", "neo"]) {
  function setup() {
    const source = readFileSync(new URL(`../runtime/${mode}-archive-controller.mjs`, import.meta.url), "utf8");
    const functions = [
      source.slice(source.indexOf("  async function sendNeuroPlayer("), source.indexOf("  function neuroContactPanel(")),
      source.slice(source.indexOf("  async function sendNeuroGm("), source.indexOf("  function gmNeuroView(")),
    ];
    let release;
    const sending = new Promise(resolve => { release = resolve; });
    const state = { store: { activeActorId: "actor" }, neuroDrafts: { thread: "First" }, neuroGmText: "First" };
    const target = { playerUserId: "player", playerActorId: "actor", contactId: "contact" };
    const game = { user: { isGM: false } };
    const context = vm.createContext({
      game, state, userId: "player",
      actorById: id => ({id}), neuroThreadId: () => "fallback",
      unifiedRouteForPerson: () => ({threadId:"thread"}), gmNeuroCurrentTarget: () => target,
      createRuntimeId: () => "operation",
      sendCityContactMessage: () => sending, saveLocal() {}, render() {},
      notify(error) { throw Error(error); },
    });
    vm.runInContext(functions.join("\n") + "\nglobalThis.send = { sendNeuroPlayer, sendNeuroGm };", context);
    return { state, game, send: context.send, release };
  }

  test(`${mode} Archive preserves text typed while a player message sends`, async () => {
    const {state, send, release} = setup();
    const pending = send.sendNeuroPlayer({id:"contact"});
    state.neuroDrafts.thread = "Next message";
    release();
    await pending;
    assert.equal(state.neuroDrafts.thread, "Next message");
  });

  test(`${mode} Archive preserves a newer GM reply while the first sends`, async () => {
    const {state, game, send, release} = setup();
    game.user.isGM = true;
    const pending = send.sendNeuroGm();
    state.neuroGmText = "Next reply";
    release();
    await pending;
    assert.equal(state.neuroGmText, "Next reply");
  });
}
