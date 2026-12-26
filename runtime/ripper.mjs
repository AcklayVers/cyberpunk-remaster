import { MODULE_ID } from "./cyberware-schema.mjs";
import {
  zonesForActor,
  fittingItems,
  previewImplant,
} from "./ripper-model.mjs";
import {
  header,
  diagram,
  detail,
  fitting,
  effects,
  esc,
  button,
  icon,
} from "./ripper-view.mjs";

const sheets = new Map();
const packId = "cyberpunk-equipment-library.implants";
const creator = () =>
  globalThis.game?.modules?.get(MODULE_ID)?.api?.implantCreator;
const library = () => globalThis.game?.packs?.get(packId);
export function clearRipper(key) {
  sheets.delete(key);
}

function pageControls(ctx) {
  const { data, state, z } = ctx;
  const back = button("page", icon("arrow-left") + " К схеме", "map");
  const strip = (label) =>
    `<div class="rp-sectionbar">${back}<b>${label}</b></div>`;
  switch (state.page) {
    case "zone":
      return detail(ctx);
    case "fit": {
      const list = fittingItems(ctx.C, ctx.actor, data, z);
      const choice = list.find((c) => c.item.id === state.choice) ?? list[0];
      state.choice = choice?.item.id;
      return fitting(ctx, list, choice);
    }
    case "health":
      return (
        strip("Человечность") +
        `<p>Предел · ${data.humanity.maxPossible}　 Hard Cost · −${data.humanity.maxPossible - data.humanity.max}</p>`
      );
    case "inventory":
      return (
        strip("Инвентарь и свободные модули") +
        (data.notInstalled.length +
        data.unlinked.length +
        data.unconfigured.length
          ? ""
          : "<p>Нет свободных имплантов.</p>")
      );
    case "all":
      return strip("Все импланты");
    case "pkt":
      return (
        strip("Полная конверсия тела") +
        (!data.showPktModels && !data.hasPktBody
          ? "<p>Корпус не установлен. Для ПКТ выберите Биосистему и корпус в инвентаре.</p>" +
            button("page", "Открыть инвентарь", "inventory")
          : "")
      );
    case "effects":
      return effects(ctx);
    case "library":
      return (
        strip("Библиотека имплантов") +
        '<div class="rp-library"><input class="rp-filter" type="search" aria-label="Поиск по библиотеке" placeholder="Найти имплант"><span>Перетащите предмет в инвентарь листа. Нажатие открывает карточку.</span><div class="rp-books">Загрузка…</div></div>'
      );
    default:
      return diagram(ctx);
  }
}

function libraryItems(host) {
  const box = host.querySelector(".rp-books");
  const pack = library();
  if (!pack || pack.visible === false) {
    box.textContent =
      "Компендиум «Импланты» недоступен. Проверьте модуль «Библиотека снаряжения» и права доступа.";
    return;
  }
  Promise.resolve()
    .then(() => pack.getIndex())
    .then((index) => {
      if (!box.isConnected) return;
      const entries = Array.from(index.values()).sort((a, b) =>
        String(a.name).localeCompare(b.name, "ru"),
      );
      box.innerHTML =
        entries
          .map(
            (i) =>
              `<button type="button" data-rp="library-item" draggable="true" data-value="${esc(i._id ?? i.id)}"><img loading="lazy" draggable="false" alt="" src="${esc(i.img || "icons/svg/item-bag.svg")}"><span>${esc(i.name)}</span></button>`,
          )
          .join("") || "В библиотеке пока нет предметов.";
      const input = host.querySelector(".rp-filter");
      if (input?.value) filterRows(host.parentElement, input.value);
    })
    .catch(() => {
      box.textContent = "Не удалось загрузить библиотеку имплантов.";
    });
}

function filterRows(root, value) {
  const search = value.trim().toLocaleLowerCase("ru");
  for (const el of root.querySelectorAll(
    ".rp-choice,.rp-books button,.cw-base-card .cw-module-row,[data-rp-section] .cw-item-row",
  )) {
    const key = (
      el.querySelector(".cw-item-name") ?? el
    ).textContent.toLocaleLowerCase("ru");
    el.classList.toggle("rp-miss", !!search && !key.includes(search));
  }
}

function switchSections(root, ctx) {
  const { state, z } = ctx;
  const page = state.page;
  const detail = page === "zone";
  for (const section of root.children) {
    if (section.matches(".rp-host,.cw-readonly-notice")) continue;
    let show = page === "all";
    if (detail) show = section.dataset.rpSection === (z.base ? "bases" : z.key);
    if (page === "inventory")
      show = section.matches(
        ".cw-base-dock,.cw-unconfigured-section,.cw-notinstalled-section,.cw-unlinked-section",
      );
    if (page === "pkt")
      show = section.matches(".cw-pkt-models-section,.cw-pkt-section");
    if (page === "health") show = section.matches(".cw-humanity-section");
    section.classList.toggle("rp-off", !show);
  }
  for (const card of root.querySelectorAll(".cw-base-card"))
    card.classList.toggle(
      "rp-off",
      detail && card.dataset.itemId !== z.base?.id,
    );
  root
    .querySelectorAll(".rp-miss")
    .forEach((node) => node.classList.remove("rp-miss"));
  root.dataset.rpPage = page;
}

function identifyBases(root, zones) {
  const labels = new Map(
    zones.filter((z) => z.base && !z.extra).map((z) => [z.base.id, z.label]),
  );
  for (const el of root.querySelectorAll(
    ".cw-base-select:not(.cw-pkt-base-replace) option,.cw-dock-target span",
  )) {
    const label = labels.get(el.value ?? el.parentElement.dataset.baseId);
    if (label) el.textContent = label + " · " + el.textContent;
  }
  for (const card of root.querySelectorAll(".cw-base-card")) {
    const label = labels.get(card.dataset.itemId);
    if (label) card.querySelector(".cw-item-name").prepend(label + " · ");
  }
}

function abilityList(C, actor) {
  const api = creator();
  if (!api?.activationStatus) return [];
  const powers = [];
  for (const item of actor.items) {
    if (
      !C.isInstalled(item) ||
      !item.flags?.["cyberpunk-implant-creator"]?.activation?.enabled
    )
      continue;
    const status = api.activationStatus(item);
    if (status) powers.push({ item, status });
  }
  return powers;
}

export function mountRipper(C, app, container, data) {
  const host = container.querySelector("[data-ripper]");
  if (!host?.parentElement) return;
  const root = host.parentElement;
  const actor = app.actor;
  const key = C.sheetKey(app);
  const actorId = actor.uuid ?? actor.id;
  const saved = sheets.get(key);
  const state =
    saved && saved.actorId === actorId
      ? saved
      : { actorId, page: "map", positions: new Map() };
  sheets.set(key, state);
  try {
    const zones = zonesForActor(C, actor, data, state.positions);
    state.positions = new Map(
      zones.filter((z) => z.base && !z.extra).map((z) => [z.base.id, z.key]),
    );
    const fallback =
      zones.find((z) => z.key === "arm-r" && z.base) ??
      zones.find((z) => z.base) ??
      zones[2];
    const selected =
      zones.find((z) => !!state.baseId && z.base?.id === state.baseId) ??
      zones.find((z) => z.key === state.zone) ??
      fallback;
    const ctx = {
      C,
      actor,
      data,
      state,
      zones,
      z: selected,
      powers: abilityList(C, actor),
    };
    const select = (z) => {
      ctx.z = z;
      state.zone = z.key;
      state.baseId = z.base?.id;
    };
    select(selected);
    if (state.page === "fit" && !data.editable) state.page = "zone";
    identifyBases(root, zones);
    root.dataset.rpHealth = data.humanityState.cssClass;
    root.classList.add("rp-ready");
    const draw = (reset = true) => {
      host.innerHTML = header(ctx) + pageControls(ctx);
      switchSections(root, ctx);
      if (state.page === "library") libraryItems(host);
      if (reset) root.scrollTop = 0;
    };
    draw(false);

    function scan() {
      const report = () => {
        state.report = true;
        draw();
        host.querySelector(".rp-report")?.scrollIntoView({ block: "nearest" });
      };
      if (
        host.classList.contains("rp-scanning") ||
        globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches
      ) {
        host.classList.remove("rp-scanning");
        report();
        return;
      }
      host.classList.add("rp-scanning");
      host.querySelector(".rp-scan span").textContent = "Пропустить";
      host.querySelector(".rp-beam").addEventListener(
        "animationend",
        () => {
          if (!host.isConnected || !host.classList.contains("rp-scanning"))
            return;
          host.classList.remove("rp-scanning");
          report();
        },
        { once: true },
      );
    }

    async function install(control, id) {
      const { z } = ctx;
      await C.runMutation(
        control,
        async () => {
          if (!C.canMutate(app) || !root.isConnected) return;
          const item = actor.items.get(id);
          const base = z.base && actor.items.get(z.base.id);
          if (
            !item ||
            !fittingItems(C, actor, data, z).some((c) => c.item.id === id)
          )
            return;
          if (z.base && !base) throw new Error("База больше не установлена.");
          if (
            C.isInstalled(item) &&
            (!base || !data.unlinked.some((m) => m.id === id))
          )
            return;
          const reason = previewImplant(C, actor, z, item).reason;
          if (reason) throw new Error(reason);
          state.page = "zone";
          if (base) await C.attachModule(actor, item, base);
          else await C.setInstalled(actor, item, true, { ripperZone: z.key });
        },
        actor,
      );
    }

    async function perform(control) {
      const { rp: action, value } = control.dataset;
      const target = zones.find((z) => z.key === value);
      if (action === "scan") {
        if (state.page !== "map") {
          state.page = "map";
          draw();
        }
        state.report = false;
        scan();
        return;
      }
      host.classList.remove("rp-scanning");
      state.report = false;
      if (action === "page") {
        state.page = value;
      } else if (action === "zone" || action === "fit") {
        if (!target) return;
        select(target);
        state.page = action;
        state.choice = null;
      } else if (action === "choose") {
        const filter = host.querySelector(".rp-filter").value;
        const list = host.querySelector(".rp-options");
        const scroll = list.scrollTop;
        state.choice = value;
        draw(false);
        host.querySelector(".rp-filter").value = filter;
        filterRows(root, filter);
        host.querySelector(".rp-options").scrollTop = scroll;
        host.querySelector(".rp-choice.rp-on")?.focus({ preventScroll: true });
        return;
      } else if (action === "open")
        return actor.items.get(value)?.sheet?.render(true);
      else if (action === "library-item") {
        const item = await library()?.getDocument(value);
        return item?.sheet?.render(true);
      } else if (!C.canMutate(app) || !data.editable) return;
      else if (action === "install") return install(control, value);
      else if (action === "limb") {
        if (!target?.limb || target.base || target !== ctx.z) return;
        return C.runMutation(
          control,
          async () => {
            if (!C.canMutate(app) || !root.isConnected) return;
            await actor.setFlag(MODULE_ID, "ripperMissing", {
              ...actor.flags?.[MODULE_ID]?.ripperMissing,
              [target.key]: !target.missing,
            });
          },
          actor,
        );
      } else if (action === "swap") {
        const source = ctx.z;
        if (
          !target ||
          !source.base ||
          target.family !== source.family ||
          source.extra ||
          target.extra
        )
          return;
        return C.runMutation(
          control,
          async () => {
            if (!C.canMutate(app) || !root.isConnected) return;
            const field = `flags.${MODULE_ID}.ripperZone`;
            const updates = [{ _id: source.base.id, [field]: target.key }];
            if (target.base)
              updates.push({ _id: target.base.id, [field]: source.key });
            await actor.updateEmbeddedDocuments("Item", updates);
          },
          actor,
        );
      } else if (action === "activate" || action === "deactivate") {
        const item = actor.items.get(value);
        if (!item || !C.isInstalled(item)) return;
        control.disabled = true;
        try {
          // The creator owns the activation queue and charge rollback.
          await creator()[action](item);
          if (root.isConnected) {
            ctx.powers = abilityList(C, actor);
            draw(false);
          }
        } finally {
          control.disabled = false;
        }
        return;
      } else return;
      draw();
    }
    host.addEventListener("click", (e) => {
      const control = e.target.closest("[data-rp]");
      if (!control || control.disabled) return;
      e.preventDefault();
      e.stopPropagation();
      void perform(control).catch((error) =>
        globalThis.ui?.notifications?.error?.(error.message),
      );
    });
    host.addEventListener("input", (e) => {
      if (e.target.matches(".rp-filter")) filterRows(root, e.target.value);
    });
    host.addEventListener("dragstart", (e) => {
      const el = e.target.closest('[data-rp="library-item"]');
      if (!el || !e.dataTransfer) return;
      e.dataTransfer.setData(
        "text/plain",
        JSON.stringify({
          type: "Item",
          uuid: `Compendium.${packId}.Item.${el.dataset.value}`,
        }),
      );
    });
    root.addEventListener("keydown", (e) => {
      if (
        e.key === "Escape" &&
        (state.page !== "map" ||
          host.classList.contains("rp-scanning") ||
          state.report)
      ) {
        e.preventDefault();
        e.stopPropagation();
        host.classList.remove("rp-scanning");
        state.report = false;
        state.page = state.page === "fit" ? "zone" : "map";
        draw();
      } else if (e.key === "Enter" && e.target.matches(".rp-filter")) {
        e.preventDefault();
        e.stopPropagation();
      } else if (
        state.page === "fit" &&
        e.target.tagName !== "INPUT" &&
        ["ArrowRight", "ArrowLeft"].includes(e.key)
      ) {
        const buttons = [...host.querySelectorAll(".rp-choice:not(.rp-miss)")];
        if (!buttons.length) return;
        e.preventDefault();
        e.stopPropagation();
        const index = buttons.findIndex((b) => b.classList.contains("rp-on"));
        buttons[
          (index + (e.key === "ArrowRight" ? 1 : -1) + buttons.length) %
            buttons.length
        ].click();
        host
          .querySelector(".rp-choice.rp-on")
          ?.scrollIntoView({ block: "nearest" });
      }
    });
  } catch (error) {
    // An unexpected third-party document must not make the original controls inaccessible.
    console.error(MODULE_ID, "Ripper", error);
    root.classList.remove("rp-ready");
    root
      .querySelectorAll(".rp-off")
      .forEach((el) => el.classList.remove("rp-off"));
    host.textContent = "Схема недоступна. Доступен полный список имплантов.";
  }
}
