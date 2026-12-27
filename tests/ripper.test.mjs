import assert from "node:assert/strict";
import test from "node:test";
import { CyberwareTab as C } from "../sheets/CyberwareTab.js";
import {
  fittingItems,
  libraryGrades,
  previewImplant,
  zonesForActor,
} from "../runtime/ripper-model.mjs";
import { diagram, detail, fitting, header } from "../runtime/ripper-view.mjs";

const ns = "cyberpunk-remaster";
function implant(id, type, flags = {}, name = id) {
  return {
    id,
    name,
    type: "equipment",
    img: "modules/cyberpunk-equipment-library/assets/test.webp",
    system: { description: { value: "" }, traits: { value: [] }, quantity: 1 },
    flags: {
      [ns]: {
        cyberware: true,
        installed: true,
        implantType: type,
        slotsUsed: 1,
        ...flags,
      },
    },
  };
}
function base(id, family = "cyber-arm", flags = {}) {
  return implant(
    id,
    "base",
    { pktFamily: family, slots: 8, ...flags },
    "Одинаковая база",
  );
}
function context(items, editable = true, previous) {
  const actor = {
    name: "Тест",
    system: { abilities: { wis: { mod: 5 } } },
    flags: { [ns]: { humanity: { current: 42 } } },
    items,
  };
  const data = C.prepareData(actor, { editable });
  const zones = zonesForActor(C, actor, data, previous);
  return { C, actor, data, zones, z: zones[2], state: {}, powers: [] };
}

test("Ripper keeps the full list and slot costs per item id, even for identically named bases", () => {
  const mods = Array.from({ length: 7 }, (_, k) =>
    implant("m" + k, "module", { parentId: "right", slotsUsed: k ? 1 : 2 }),
  );
  const ctx = context([
    base("right"),
    base("left"),
    ...mods,
    implant("opposite", "module", { parentId: "left" }),
  ]);
  assert.equal(ctx.zones.length, 11);
  assert.equal(ctx.z.used, 8);
  assert.equal(ctx.z.items.length, 7);
  assert.deepEqual(
    ctx.zones[7].items.map((i) => i.id),
    ["opposite"],
  );
  assert.match(diagram(ctx), /rp-more">\+4</);
  assert.match(detail(ctx), /Модули в базе · 7/);
  assert.match(detail(ctx), /rp-filter/);
});
test("Sides survive a missing partner and grade changes; extra, named and other bases remain reachable", () => {
  const l = base("l", "cyber-leg", { ripperZone: "leg-l" });
  const replacement = C.pktBaseReplacementSource(
    { id: "b", toObject: () => ({ system: {} }) },
    l,
    { id: "shell" },
  );
  assert.equal(replacement.flags[ns].ripperZone, "leg-l");
  const ctx = context(
    [
      l,
      base("a"),
      base("b"),
      base("c"),
      base("other", "custom"),
      base("eye", "cyber-eye", { pktQuantityIndex: 1 }),
    ],
    true,
    new Map([["a", "arm-l"]]),
  );
  assert.equal(ctx.zones[4].base, undefined);
  assert.equal(ctx.zones[9].base.id, "l");
  assert.equal(ctx.zones[7].base.id, "a");
  assert.equal(ctx.zones[5].base.id, "eye");
  assert.deepEqual(
    ctx.zones.slice(11).map((z) => z.base.id),
    ["c", "other"],
  );
  assert.equal(
    new Set(ctx.zones.filter((z) => z.base).map((z) => z.base.id)).size,
    6,
  );
});
test("Preview uses library family, free modules, real costs, limits and Humanity, without writes", () => {
  const selected = implant("new", "module", {
    installed: false,
    slotsUsed: 2,
    pktParentFamily: "cyber-arm",
    hardCost: 3,
    stressFormula: "2d6+1d4",
  });
  const loose = implant("loose", "module", {
    hardCost: 2,
    parentId: "removed",
  });
  const eye = implant("lens", "module", {
    installed: false,
    pktParentFamily: "cyber-eye",
  });
  const ctx = context([base("r"), selected, loose, eye]);
  const before = structuredClone(ctx.actor);
  const options = fittingItems(C, ctx.actor, ctx.data, ctx.z);
  assert.deepEqual(
    options.map((c) => c.item.id),
    ["new", "loose"],
  );
  const cost = previewImplant(C, ctx.actor, ctx.z, selected);
  assert.equal(cost.after.max, 85);
  assert.equal(cost.used, 2);
  assert.equal(cost.range.low, 26);
  assert.equal(cost.range.high, 39);
  assert.equal(cost.range.state.label, "Диссоциация");
  const free = previewImplant(C, ctx.actor, ctx.z, loose);
  assert.equal(free.after.max, free.before.max);
  assert.equal(free.formula, "0");
  assert.deepEqual(ctx.actor, before);
  assert.match(fitting(ctx, options, options[0]), /26–39/);
  const tooBig = previewImplant(C, ctx.actor, { ...ctx.z, used: 7 }, selected);
  assert.match(tooBig.reason, /слотов/);
});
test("Ripper keeps inventory and the complete list, without an embedded compendium", () => {
  const ctx = context([base("r")]);
  const nav = header(ctx);
  assert.equal((nav.match(/class="rp-nav"/g) ?? []).length, 1);
  for (const page of ["map", "inventory", "pkt", "effects", "all"]) {
    assert.match(nav, new RegExp(`data-value="${page}"`));
  }
  const empty = fitting(ctx, [], undefined);
  assert.match(empty, /data-value="inventory"/);
  assert.doesNotMatch(nav + empty, /Библиотека|data-value="library"/);
});

test("Unlink removes all historical base links in one write without extracting the module", async () => {
  const item = implant("m", "module", { parentId: "right" });
  item.flags["cyberpunk-equipment-library"] = { parentId: "left" };
  item.flags["cyberpunk-cyberware"] = { parentId: "obsolete" };
  const updates = [];
  item.update = async (update) => updates.push(update);
  item.unsetFlag = async (scope, key) =>
    updates.push({ [`flags.${scope}.${key}`]: null });
  const actor = { isOwner: true, items: new Map([[item.id, item]]) };
  let unlink;
  const button = {
    dataset: { itemId: item.id },
    addEventListener: (type, fn) => {
      unlink = fn;
    },
  };
  const container = {
    querySelector: () => null,
    querySelectorAll: (sel) => (sel === ".cw-unlink-btn" ? [button] : []),
  };
  class Sheet extends C {
    static runMutation(_button, fn) {
      return fn();
    }
  }
  Sheet.activateListeners({ actor }, container);
  unlink({ preventDefault() {}, stopPropagation() {} });
  assert.deepEqual(updates, [
    {
      "flags.cyberpunk-remaster.parentId": null,
      "flags.cyberpunk-equipment-library.parentId": null,
      "flags.cyberpunk-cyberware.parentId": null,
    },
  ]);
});

test("Library grades replace stock suggestions without dropping authored bases or legacy support", () => {
  const catalog = [
    "cyberpunk-remaster.cyberpunk-items",
    "cyberpunk-equipment-library.implants",
    "world.local",
  ].map((packId) => ({ packId }));
  assert.deepEqual(libraryGrades(catalog, true), catalog.slice(1));
  assert.deepEqual(libraryGrades(catalog, false), catalog);
});
test("Non-editors have no fitting or swap controls; escaped labels never become markup", () => {
  const b = base("r");
  b.name = '<img onerror="test">';
  const m = implant(
    "m",
    "module",
    { parentId: "r" },
    '"><script>alert(1)</script>',
  );
  const ctx = context([b, m], false);
  const html = diagram(ctx) + detail(ctx);
  assert.doesNotMatch(
    html,
    /data-rp="(?:swap|fit|install)"|<script>|<img onerror=/,
  );
  assert.match(html, /&lt;script&gt;/);
});
test("Capacity and preview use each external implant's slot count and real PKT limits", () => {
  const armor = implant("armor", "external", { slotsUsed: 2 });
  const ctx = context([armor, implant("shell", "base", { pktBody: true })]);
  assert.equal(ctx.zones[3].used, 2);
  assert.equal(ctx.zones[3].limit, 14);
  assert.equal(context([armor]).zones[3].limit, 7);
  assert.equal(ctx.zones[10].limit, 7);
});

test("Ripper distinguishes an empty socket from an absent limb, and covers the latter with a prosthesis", () => {
  const ctx = context([]);
  ctx.actor.flags[ns].ripperMissing = { "leg-l": true };
  const zones = zonesForActor(C, ctx.actor, ctx.data);
  assert.equal(zones[4].missing, false);
  assert.equal(zones[9].missing, true);
  ctx.actor.items.push(base("leg", "cyber-leg", { ripperZone: "leg-l" }));
  const equipped = zonesForActor(C, ctx.actor, C.prepareData(ctx.actor));
  assert.equal(equipped[9].missing, false);
  assert.equal(equipped[9].base.id, "leg");
});
