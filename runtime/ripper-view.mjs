import { previewImplant } from "./ripper-model.mjs";

const chars = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};
export const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (ch) => chars[ch]);
export const icon = (name) =>
  `<i class="fa-solid fa-${name}" aria-hidden="true"></i>`;
const image = (item) =>
  `<img src="${esc(item?.img || "icons/svg/item-bag.svg")}" alt="" draggable="false">`;
export function button(
  action,
  label,
  value = "",
  style = "",
  disabled = false,
) {
  return `<button type="button" data-rp="${action}" data-value="${esc(value)}" class="${style}" ${disabled ? "disabled" : ""}>${label}</button>`;
}
const count = (z) =>
  z.family && !z.base ? "—" : `<strong>${z.used}</strong> / ${z.limit}`;
const art = (z) => (z.base ? image(z.base) : icon(z.icon));
const title = (z) =>
  z.missing
    ? "Конечность отсутствует"
    : z.family && !z.base
      ? "Нет базы"
      : z.base?.name || z.label + " импланты";
const specs = (z) =>
  z.family && !z.base
    ? "Нет базы"
    : `${z.base ? "Модулей" : "Имплантов"} · ${z.items.length}`;
const navItem = (active, value, label) =>
  button("page", label, value, active === value ? "rp-on" : "");
const back = () =>
  button("page", icon("arrow-left") + " К схеме", "map", "rp-back");

export function header({ data, state, powers }) {
  const h = data.humanity;
  const lost = h.maxPossible
    ? Math.round((100 * (h.maxPossible - h.max)) / h.maxPossible)
    : 0;
  const active = powers.filter((p) => p.status.active).length;
  const pending =
    data.notInstalled.length + data.unlinked.length + data.unconfigured.length;
  return `<div class="rp-top">
    <b class="rp-logo">${icon("wave-square")} ХРОМ</b>
    ${button("page", icon(data.hasPktBody ? "microchip" : "user") + " " + (data.hasPktBody ? "ПКТ" : "Тело"), "pkt", "rp-mode")}
    <button type="button" data-rp="scan" class="rp-scan" title="Сканировать" aria-label="Сканировать">${icon("expand")} <span>Сканировать</span></button>
    ${button("page", `<span>${icon("heart-pulse")} Человечность <b>${h.current} / ${h.max}</b></span><span class="rp-meter"><i style="width:${data.humanityStatePercent}%"></i><em style="width:${lost}%"></em></span><small>${esc(data.humanityState.label)} · ${data.humanityStatePercent}% ${icon("angle-down")}</small>`, "health", "rp-health")}
  </div><div class="rp-nav" aria-label="Разделы Хрома">
    ${navItem(state.page, "map", "Схема")}
    ${navItem(state.page, "inventory", "Инвентарь · " + pending)}
    ${navItem(state.page, "pkt", "Модели ПКТ")}
    ${navItem(state.page, "effects", icon("bolt") + " Эффекты" + (active ? " · " + active : ""))}
    ${navItem(state.page, "all", "Все импланты")}
  </div>`;
}

function card(z, selected, powers) {
  const list = z.items.slice(0, 3);
  const names = z.items.map((i) => i.name).join(" · ");
  const markers = list
    .map(
      (i) =>
        `<span class="rp-socket ${powers.some((p) => p.item.id === i.id && p.status.active) ? "rp-lit" : ""}" title="${esc(i.name)} · ${i.slotsUsed} сл.">${image(i)}${i.slotsUsed > 1 ? `<b>${i.slotsUsed}</b>` : ""}</span>`,
    )
    .join("");
  return `<button type="button" class="rp-rack ${z === selected ? "rp-selected" : ""} ${z.used > z.limit ? "rp-excess" : ""}" data-rp="zone" data-value="${esc(z.key)}" title="${esc([title(z), names].filter(Boolean).join(" · "))}" aria-label="${esc(z.label)} · ${specs(z)} · Открыть">
    <span class="rp-line"><b>${esc(z.label)}</b><span>${count(z)}</span></span>
    <span class="rp-sockets"><span class="rp-main">${art(z)}</span>${markers || `<small>${z.missing ? "Отсутствует" : z.family && !z.base ? "Нет базы" : "Пусто"}</small>`}${z.items.length > 3 ? `<b class="rp-more">+${z.items.length - 3}</b>` : ""}</span>
    <span class="rp-sub">${z.family && !z.base ? "Открыть зону" : specs(z)} ${icon("angle-right")}</span>
  </button>`;
}
function body(zones, z, pkt, trial = false) {
  const points = trial ? [z] : zones.slice(0, 11);
  const wires = points
    .map((p) => {
      const idx = zones.indexOf(p);
      const left = idx < 5,
        x = left ? 0 : 100,
        y = (idx % 5) * 20 + 10;
      if (idx >= 10) return "";
      return `<path class="${z === p ? "hot" : ""}" vector-effect="non-scaling-stroke" d="M${x} ${y} H${left ? 10 : 90} L${left ? 22 : 78} ${p.y} H${p.x}"/>`;
    })
    .join("");
  const pins = points
    .map(
      (p) =>
        `<button type="button" class="rp-pin ${p === z ? "rp-selected" : ""}" style="left:${p.x}%;top:${p.y}%" title="${esc(p.label)}" aria-label="${esc(p.label)}" data-rp="zone" data-value="${esc(p.key)}" ${trial ? "disabled" : ""}></button>`,
    )
    .join("");
  const missing = zones.filter((p) => p.missing && (!trial || p !== z));
  return `<div class="rp-stage ${pkt ? "rp-pkt" : ""}" data-part="${esc(z.key)}"><div class="rp-aura"></div>
    <div class="rp-form"></div>${!z.missing || trial ? '<div class="rp-form rp-glow"></div>' : ""}
    ${missing.map((p) => `<div class="rp-absent" data-part="${p.key}"></div>`).join("")}
    <div class="rp-form rp-xray"></div><svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">${wires}</svg>${pins}<div class="rp-beam"></div>
    </div>`;
}
export function diagram(ctx) {
  const { actor, data, zones, z, state, powers } = ctx;
  const extras = zones.slice(10);
  const missing = zones.filter((zone) => zone.family && !zone.base);
  const loaded = zones.filter((zone) => zone.limit && zone.used >= zone.limit);
  return `<div class="rp-info"><b>${esc(actor.name)}</b>${extras.map((zone) => button("zone", icon(zone.icon) + " " + esc(zone.label) + " " + count(zone), zone.key)).join("")}</div>
    <div class="rp-map">
      ${body(zones, z, data.hasPktBody)}
      ${zones
        .slice(0, 10)
        .map((zone) => card(zone, z, powers))
        .join("")}
    </div>
    ${state.report ? `<div class="rp-report" role="status"><b>${icon("check")} Диагностика · ${zones.length} зон</b><span>Без базы · ${missing.length}</span><span>Заполнено · ${loaded.length}</span><span>Свободные модули · ${data.unlinked.length}</span>${[...missing, ...loaded].map((zone) => button("zone", esc(zone.label) + " · " + count(zone), zone.key)).join("")}</div>` : ""}
    <div class="rp-footer"><span class="rp-hero">${art(z)}</span><div class="rp-caption"><small>${esc(z.label)} · ${specs(z)}</small>
    <strong>${esc(title(z))}</strong><span>${z.family && !z.base ? "Открыть зону для установки" : `Слоты · ${count(z)}`}</span></div>
    <div class="rp-actions">${button("zone", icon("layer-group") + " Открыть " + (z.base ? "модули" : "зону"), z.key, "rp-cta")}
    ${data.editable ? button("fit", icon("plus") + " Примерить", z.key) : ""}</div></div>`;
}

export function detail({ z, data, zones }) {
  const pair = zones.find(
    (other) =>
      !other.extra && other !== z && other.family && other.family === z.family,
  );
  return `<div class="rp-sectionbar">${back()}<b>${esc(z.label)}</b>${button("page", "Все импланты", "all")}</div>
    <div class="rp-footer"><div class="rp-hero">${art(z)}</div>
      <div class="rp-caption"><small>${specs(z)} · Слоты ${count(z)}</small><strong>${esc(title(z))}</strong>
      ${z.limit ? `<span>Свободно · ${Math.max(0, z.limit - z.used)}</span>` : ""}</div>
      <div class="rp-actions">${data.editable ? button("fit", icon("plus") + " Примерить", z.key, "rp-cta") : ""}
        ${!z.base && z.limb && data.editable ? button("limb", z.missing ? "Вернуть на схему" : "Отметить отсутствие", z.key) : ""}
        ${z.base && !z.extra && pair && data.editable ? button("swap", icon("right-left") + " Сменить сторону", pair.key) : ""}
      </div>
    </div>
    <div class="rp-sectionbar"><b>${z.base ? "Модули в базе" : "Установлено"} · ${z.items.length}</b>
     ${z.items.length > 3 ? '<input type="search" class="rp-filter" placeholder="Поиск по названию" aria-label="Найти установленный имплант">' : ""}</div>
     ${z.items.length ? "" : `<p>${z.family && !z.base ? "В этой зоне пока нет базы." : "Здесь пока ничего не установлено."}</p>`}`;
}

export function fitting(ctx, choices, choice) {
  const { C, actor, z, zones, data } = ctx;
  const item = choice?.item;
  const head = `<div class="rp-sectionbar">${button("zone", icon("arrow-left") + " Назад", z.key)}<b>Примерка · ${esc(z.label)}</b>${button("page", "Инвентарь", "inventory")}</div>`;
  if (!item)
    return (
      head +
      "<p>Подходящих предметов в инвентаре нет. Перетащите имплант из компендиума в инвентарь персонажа.</p>"
    );
  const p = previewImplant(C, actor, z, item);
  const options = choices
    .map((c) =>
      button(
        "choose",
        image(c.item) +
          `<span>${esc(c.item.name)}<small>${c.linked ? "Свободный модуль" : "В инвентаре"}</small></span>`,
        c.item.id,
        "rp-choice " + (c === choice ? "rp-on" : ""),
      ),
    )
    .join("");
  const hint =
    p.reason ||
    (p.already
      ? "Уже установлен. Изменится только привязка."
      : p.formula === "0"
        ? "Без броска Stress Cost."
        : p.range
          ? `После броска · ${p.range.low}–${p.range.high}. Худший исход · ${p.range.state.label}`
          : "Потеря определяется вручную.");
  return (
    head +
    `<div class="rp-fitting">
    <div class="rp-pick"><input class="rp-filter" type="search" aria-label="Поиск по инвентарю" placeholder="Найти имплант"><div class="rp-options">${options}</div><p class="rp-empty" role="status">Ничего не найдено</p></div>
    ${body(zones, z, data.hasPktBody, true)}
    <div class="rp-comparison">${image(item)}<b>${esc(item.name)}</b>
      ${button("open", "Карточка предмета", item.id)}
      <span>Слоты <b>${z.used} → ${p.used} / ${p.limit}</b></span>
      <span>Максимум <b>${p.before.max} → ${p.after.max}</b></span>
      <span>Текущая <b>${p.before.current} → ${p.after.current}</b></span>
      <span>Hard Cost <b>${p.already ? 0 : C.getHardCost(item)}</b></span>
      <span>Stress Cost <b>${esc(p.formula ?? "—")}</b></span>
      <p class="${p.reason || p.range?.state.cssClass.match(/danger|psychosis/) ? "rp-danger" : ""}">${esc(hint)}</p>
    </div></div>
    <div class="rp-sectionbar">${button("zone", "Отменить", z.key)}${button("install", icon("check") + " " + (p.already ? "Привязать" : "Установить"), item.id, "rp-cta", !!p.reason || !data.editable)}</div>
    <small>Примерка не меняет персонажа. Stress Cost применяется вручную.</small>`
  );
}
export function effects({ powers, data }) {
  return (
    `<div class="rp-sectionbar">${back()}<b>Эффекты имплантов</b></div>` +
    (powers
      .map(({ item, status: s }) => {
        const duration =
          Number.isFinite(s.remaining) && s.duration?.unit === "rounds"
            ? ` · ${Math.ceil(s.remaining / 6)} раунд. до конца`
            : "";
        return `<div class="rp-effect">${image(item)}<div>${button("open", esc(item.name), item.id)}<span>${esc(s.name)} · ${s.active ? "Активен" + duration : "Не активен"} ${s.charges ? " · Заряды " + esc(s.charges) : ""}</span></div>
    ${data.editable ? button(s.active ? "deactivate" : "activate", s.active ? "Отключить" : "Активировать", item.id, "", !s.active && !s.available) : ""}</div>`;
      })
      .join("") || "<p>Нет установленных имплантов с активацией.</p>")
  );
}
