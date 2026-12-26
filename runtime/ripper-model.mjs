import { humanityState } from "./humanity.mjs";
import { parseStressDice } from "./pkt-model.mjs";

// The drawing is a front view. Left/right always refer to the actor.
const layout = [
  ["eye-r", "Правый глаз", "cyber-eye", "eye", 47, 7],
  ["ears", "Слух", "cyber-audio", "ear-listen", 44, 10],
  ["arm-r", "Правая рука", "cyber-arm", "hand", 29, 32],
  ["external", "Внешние", null, "shield-halved", 40, 38],
  ["leg-r", "Правая нога", "cyber-leg", "shoe-prints", 40, 62],
  ["eye-l", "Левый глаз", "cyber-eye", "eye", 53, 7],
  ["neural", "Нейросистема", "neural-link", "brain", 50, 16],
  ["arm-l", "Левая рука", "cyber-arm", "hand", 71, 32],
  ["internal", "Внутренние", null, "heart-pulse", 58, 31],
  ["leg-l", "Левая нога", "cyber-leg", "shoe-prints", 60, 62],
  ["fashion", "Стилевые", null, "wand-magic-sparkles", 50, 3],
];

export function baseFamily(C, item) {
  const family = C.getFlag(item, "pktFamily");
  if (family && layout.some((row) => row[2] === family)) return family;
  const name = String(item?.name ?? "").toLowerCase();
  if (/рук[аиу]|киберрук|cyber.?arm/.test(name)) return "cyber-arm";
  if (/ног[аиу]|киберног|cyber.?leg/.test(name)) return "cyber-leg";
  if (/глаз|оптик|cyber.?eye/.test(name)) return "cyber-eye";
  if (/аудио|слух|audio/.test(name)) return "cyber-audio";
  if (/нейролинк|neural.?link/.test(name)) return "neural-link";
  return family || "";
}

export function zonesForActor(C, actor, data, previous = new Map()) {
  const zones = layout.map(([key, label, family, icon, x, y]) => {
    const capacity = data[key + "Capacity"];
    const items = capacity ? data[key === "fashion" ? key : key + "s"] : [];
    const limb = family === "cyber-arm" || family === "cyber-leg";
    const missing =
      limb &&
      actor.flags?.["cyberpunk-remaster"]?.ripperMissing?.[key] === true;
    return {
      key,
      label,
      family,
      icon,
      x,
      y,
      items,
      limb,
      missing,
      used: capacity?.used ?? 0,
      limit: capacity?.limit ?? 0,
    };
  });
  const bases = new Map(data.bases.map((base) => [base.id, base]));
  const pending = actor.items
    .filter((i) => bases.has(i.id))
    .map((item) => {
      const family = baseFamily(C, item);
      const pair = zones.filter((z) => z.family === family);
      const side = C.getFlag(item, "ripperZone");
      const named = /лев(ая|ый|ое)|\bleft\b/i.test(item.name)
        ? "-l"
        : /прав(ая|ый|ое)|\bright\b/i.test(item.name)
          ? "-r"
          : null;
      const index = C.getFlag(item, "pktQuantityIndex");
      const preferred =
        pair.find((z) => z.key === side) ??
        (named && pair.find((z) => z.key.endsWith(named))) ??
        pair.find((z) => z.key === previous.get(item.id)) ??
        (index != null ? pair[index] : null);
      const priority =
        side && side === preferred?.key
          ? 0
          : named
            ? 1
            : previous.has(item.id)
              ? 2
              : preferred
                ? 3
                : 4;
      return { item, preferred, priority, pair };
    });
  // A higher-priority side claims its slot first. Never collapse duplicate bases.
  for (const { item, preferred, pair } of pending.sort(
    (a, b) => a.priority - b.priority,
  )) {
    const base = bases.get(item.id);
    let zone =
      preferred && !preferred.base ? preferred : pair.find((z) => !z.base);
    if (!zone) {
      zone = {
        key: "extra-" + item.id,
        label: base.name,
        icon: "microchip",
        family: baseFamily(C, item),
        extra: true,
        x: 50,
        y: 38,
      };
      zones.push(zone);
    }
    Object.assign(zone, {
      base,
      items: base.modules,
      missing: false,
      used: base.usedSlots,
      limit: base.totalSlots,
    });
  }
  return zones;
}

export function fittingItems(C, actor, data, zone) {
  const free = new Set(data.unlinked.map((item) => item.id));
  const stored = new Set(data.notInstalled.map((item) => item.id));
  const target = zone.base ? "module" : zone.family ? "base" : zone.key;
  return actor.items
    .filter(
      (item) =>
        (free.has(item.id) || stored.has(item.id)) &&
        !C.isPktBody(item) &&
        C.getImplantType(item) === target &&
        (target !== "base" || baseFamily(C, item) === zone.family),
    )
    .map((item) => {
      const family = C.getFlag(item, "pktParentFamily");
      const mismatch =
        target === "module" &&
        !!family &&
        !!zone.family &&
        family !== zone.family;
      return { item, mismatch, linked: free.has(item.id) };
    })
    .filter((candidate) => !candidate.mismatch);
}

export function libraryGrades(catalog, libraryActive) {
  // Old worlds and authored models may still use custom bases. Exclude only
  // Remaster's built-in alternatives while the implant library is present.
  if (!libraryActive) return catalog;
  return catalog.filter(
    (entry) => entry.packId !== "cyberpunk-remaster.cyberpunk-items",
  );
}

export function previewImplant(C, actor, zone, item) {
  const installed = actor.items.filter(
    (i) => C.isCyberware(i) && C.isInstalled(i),
  );
  const already = C.isInstalled(item);
  const before = C.getHumanity(actor, installed);
  const after = already ? before : C.getHumanity(actor, [...installed, item]);
  const type = C.getImplantType(item);
  const slots =
    type === "base"
      ? C.getSlots(item)
      : type === "module"
        ? C.getSlotsUsed(item)
        : C.implantSlotUsage(item);
  const used = type === "base" ? 0 : zone.used + slots;
  const limit = type === "base" ? slots : zone.limit;
  let reason = C.installationValidation(actor, item);
  if (
    type === "module" &&
    (!zone.base || (!C.getRuleSetting("ignoreSlotLimits") && used > limit))
  ) {
    reason ||= "Недостаточно свободных слотов в базе.";
  }
  const formula = already ? "0" : C.getStressFormula(item);
  let range = null;
  if (formula != null) {
    try {
      const { d4, d6 } = parseStressDice(formula);
      const low = Math.max(0, after.current - d4 * 4 - d6 * 6);
      const high = Math.max(0, after.current - d4 - d6);
      range = {
        low,
        high,
        state: humanityState(
          after.maxPossible ? Math.round((100 * low) / after.maxPossible) : 0,
        ),
      };
    } catch {
      // Custom Foundry expressions are displayed verbatim, never evaluated here.
    }
  }
  return { slots, used, limit, reason, formula, range, before, after, already };
}
