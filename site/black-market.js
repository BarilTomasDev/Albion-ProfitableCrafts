import { AlbionApiClient } from "./engine/api/client.js";
import { blackMarketRows, budgetPlan, familyIds, marginLevel, sortRows } from "./engine/calc/black-market.js";
import { productionBonus, returnRate } from "./engine/calc/formulas.js";
import { HistoryBook } from "./engine/calc/liquidity.js";
import { PriceBook } from "./engine/calc/price-book.js";
import { BLACK_MARKET } from "./engine/calc/routes.js";
import { $, categoryLabel, debounce, el, fillSelect, fmt, setupDrawer } from "./common.js";

const TIERS = [4, 5, 6, 7, 8];
const ENCHANTS = [0, 1, 2, 3, 4];
const QUALITIES = [1, 2, 3, 4, 5];
const COLUMNS = 8;
const SORT_KEYS = ["name", "tier", "price", "cost", "profit", "margin", "expectedProfit", "volume", "age"];

/** Page fields kept in the address, so a view can be shared or restored. */
const FIELDS = {
  family: "f-family",
  model: "f-model",
  city: "p-city",
  focus: "p-focus",
  fee: "p-fee",
  flat: "p-flat",
  premium: "p-premium",
  mode: "p-mode",
  quality: "p-quality",
  loss: "p-loss",
  age: "p-age",
  budget: "b-budget",
};
const defaults = {};

const state = {
  data: null,
  client: null,
  /** Prices and history per family, fetched when the family is first shown. */
  cache: new Map(),
  pending: new Set(),
  failed: new Set(),
  /** Rows of the family for the current settings, before the table filters. */
  rows: [],
  selected: new Set(),
  open: new Set(),
  sort: { key: "margin", dir: -1 },
};

const family = () => $("f-family").value;
const itemsOf = (name) => state.data.items.filter((i) => i.craftingCategory === name);
const modelOf = (base) => base.replace(/^T\d_/, "");
const itemName = (id) => state.data.names[id] ?? id;
const percent = (value) => `${(value * 100).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const hours = (h) => (h === null ? "–" : h < 1 ? "< 1 h" : `${Math.round(h)} h`);
const money = (n) => (n === null ? "–" : fmt(n));
const volume = (n) => (n === null ? "–" : n.toLocaleString("fr-FR", { maximumFractionDigits: n < 10 ? 1 : 0 }));

const chipId = (group, name) => `${group}-${name}`;
const chipOn = (group, name) => $(chipId(group, name)).checked;

function addChips(container, group, key, names, labelOf) {
  for (const name of names) {
    const id = chipId(group, name);
    const input = el("input", { id, type: "checkbox" });
    input.checked = true;
    container.append(el("label", { class: "chip" }, input, el("span", {}, labelOf(name))));
    FIELDS[`${key}${name}`] = id;
  }
}

const readField = (id) => ($(id).type === "checkbox" ? ($(id).checked ? "1" : "0") : $(id).value);

function writeField(id, value) {
  if ($(id).type === "checkbox") $(id).checked = value === "1";
  else $(id).value = value;
}

function saveView() {
  const params = new URLSearchParams();
  for (const [key, id] of Object.entries(FIELDS)) {
    const value = readField(id);
    if (value !== defaults[id]) params.set(key, value);
  }
  if (state.sort.key !== "margin" || state.sort.dir !== -1) params.set("sort", `${state.sort.key}:${state.sort.dir}`);
  const hash = params.toString();
  history.replaceState(null, "", hash ? `#${hash}` : location.pathname + location.search);
}

function restoreView() {
  const params = new URLSearchParams(location.hash.slice(1));
  // The family comes first: it decides which models can be chosen.
  for (const [key, id] of Object.entries(FIELDS)) {
    const wanted = params.get(key);
    if (wanted === null) continue;
    writeField(id, wanted);
    if ($(id).type !== "checkbox" && $(id).value !== wanted) writeField(id, defaults[id]);
    if (key === "family") fillModels();
  }
  const [key, dir] = (params.get("sort") ?? "").split(":");
  if (SORT_KEYS.includes(key) && (dir === "1" || dir === "-1")) state.sort = { key, dir: Number(dir) };
}

const number = (id, fallback = 0) => {
  const text = $(id).value.trim();
  const value = Number(text);
  return text !== "" && Number.isFinite(value) && value >= 0 ? value : fallback;
};

function readParams() {
  const { config } = state.data;
  return {
    craftCity: $("p-city").value,
    premium: $("p-premium").checked,
    saleMode: $("p-mode").value,
    quality: Number($("p-quality").value),
    focus: $("p-focus").checked,
    focusBonus: config.focusBonus,
    stationFeePer100Nutrition: number("p-fee"),
    stationFeePerCraft: number("p-flat"),
    lossRate: Math.min(100, number("p-loss")) / 100,
    maxAgeHours: number("p-age") || config.maxAgeHours,
  };
}

function fillModels() {
  const models = new Map();
  for (const item of itemsOf(family())) {
    const key = modelOf(item.base);
    if (!models.has(key)) models.set(key, (item.name ?? key).replace(/^(Adept|Expert|Master|Grandmaster|Elder)'s /, ""));
  }
  const select = $("f-model");
  select.replaceChildren();
  fillSelect(select, [["", "Tous"], ...[...models].sort((a, b) => a[1].localeCompare(b[1], "fr"))]);
}

/** Marks the cities that specialise in the family, and states the return rate in use. */
function describeCity() {
  const { bonuses, config } = state.data;
  const name = family();
  const specialised = config.royalCities.filter((city) => (bonuses[city]?.categories[name] ?? 0) > 0);
  for (const option of $("p-city").options) {
    option.textContent = specialised.includes(option.value) ? `${option.value} (bonus)` : option.value;
  }
  const params = readParams();
  const bonus = bonuses[params.craftCity];
  if (!bonus) {
    $("city-hint").textContent = "Bonus de cette ville inconnu.";
    return;
  }
  const rate = returnRate(productionBonus(bonus, name, params.focus ? params.focusBonus : 0));
  const where = specialised.length === 0 ? "aucune ville royale n'a de bonus pour cette famille" : specialised.includes(params.craftCity) ? "bonus de spécialité compris" : `le bonus de spécialité est à ${specialised.join(", ")}`;
  $("city-hint").textContent = `Retour de ressources : ${percent(rate)} · ${where}.`;
}

function recompute() {
  const entry = state.cache.get(family());
  const params = readParams();
  // Age is only marked, never filtered out.
  const book = new PriceBook(entry?.prices ?? [], Date.now(), Number.POSITIVE_INFINITY);
  state.rows = blackMarketRows(itemsOf(family()), book, entry?.history ?? null, state.data.bonuses, params);
  describeCity();
  showState();
  render();
}

function showState() {
  const name = family();
  const entry = state.cache.get(name);
  const loading = state.pending.has(name);
  const notice = $("notice");
  const pill = $("age-pill");
  $("status").textContent = loading ? "Récupération des prix…" : "";
  $("refresh").disabled = loading;

  let message = "";
  if (!loading && state.failed.has(name)) {
    message = entry
      ? "L'API de prix n'a pas répondu ou limite le débit : les prix affichés sont ceux du dernier relevé."
      : "L'API de prix n'a pas répondu ou limite le débit : réessaie dans quelques minutes avec « Actualiser les prix ».";
  } else if (entry && !entry.prices.some((p) => p.sellMin > 0 || p.buyMax > 0)) {
    message = "L'API ne connaît aucun prix pour cette famille en ce moment.";
  } else if (entry && entry.history === null) {
    message = "L'historique des ventes n'a pas pu être récupéré : la colonne « Vendus / jour » est vide.";
  }
  notice.textContent = message;
  notice.hidden = message === "";

  pill.hidden = !entry;
  if (entry) {
    const minutes = Math.max(0, Math.round((Date.now() - entry.fetchedAt) / 60000));
    pill.textContent = `Relevé il y a ${minutes} min`;
    pill.className = `pill ${minutes <= 30 ? "fresh" : "old"}`;
  }
}

/** Asks the price API for the family shown: items on the Black Market, materials in the royal cities. */
async function load(force = false) {
  const name = family();
  state.open.clear();
  if (state.pending.has(name) || (!force && state.cache.has(name))) {
    recompute();
    return;
  }
  state.pending.add(name);
  state.failed.delete(name);
  recompute();
  try {
    const { products, ingredients } = familyIds(itemsOf(name));
    const ids = [...new Set([...products, ...ingredients])].sort();
    const locations = [BLACK_MARKET, ...state.data.config.royalCities];
    const prices = await state.client.getPrices(ids, { locations, qualities: QUALITIES });
    let sales = null;
    try {
      const date = new Date(Date.now() - 8 * 86_400_000).toISOString().slice(0, 10);
      const series = await state.client.getHistory(products, { locations: [BLACK_MARKET], qualities: QUALITIES, timeScale: 24, date });
      sales = new HistoryBook(series, Date.now());
    } catch (error) {
      console.error(error);
    }
    state.cache.set(name, { prices, history: sales, fetchedAt: Date.now() });
  } catch (error) {
    console.error(error);
    state.failed.add(name);
  } finally {
    state.pending.delete(name);
    if (family() === name) recompute();
  }
}

function visibleRows() {
  const model = $("f-model").value;
  const rows = state.rows.filter((r) => (!model || modelOf(r.base) === model) && chipOn("t", r.tier) && chipOn("e", r.enchant));
  return sortRows(rows, state.sort.key, state.sort.dir);
}

const line = (list, label, value, attrs = {}) => list.append(el("li", attrs, el("span", {}, label), el("span", {}, value)));

function detailRow(r) {
  const { cost, sale } = r;
  const craft = el("ul");
  for (const input of cost.inputs) {
    const unit = input.unitPrice === null ? "prix manquant" : `à ${fmt(input.unitPrice)}, ${hours(input.ageHours)}`;
    const kind = input.returnable ? "" : ", non rendu";
    line(craft, `${input.count} × ${itemName(input.id)} (${unit}${kind})`, money(input.unitPrice === null ? null : input.count * input.unitPrice));
  }
  line(craft, `Retour de ressources (${percent(cost.returnRate)})`, `− ${fmt(cost.returned)}`);
  line(craft, cost.feeKnown ? "Frais de station" : "Frais de station (valeur d'item inconnue : frais fixes seuls)", fmt(cost.stationFee));
  if (cost.silver > 0) line(craft, "Silver demandé par la recette", fmt(cost.silver));
  line(craft, "Coût de craft", money(cost.total));

  const selling = el("ul");
  line(selling, $("p-mode").value === "instant" ? "Meilleur ordre d'achat" : "Ordre de vente le plus bas", money(sale.price));
  line(selling, "Âge de ce prix", hours(sale.ageHours));
  line(selling, "Taxe de vente", `− ${fmt(sale.tax)}`);
  if (sale.setupFee > 0) line(selling, "Frais de mise en vente", `− ${fmt(sale.setupFee)}`);
  line(selling, "Revenu net", money(sale.net));

  const result = el("ul");
  line(result, "Profit net", money(r.profit));
  line(result, "Marge", r.margin === null ? "–" : percent(r.margin));
  line(result, "Profit espéré avec le risque de perte", money(r.expectedProfit));
  line(result, "Qualité de référence", $("p-quality").options[r.quality - 1].textContent);
  line(result, "Vendus par jour, qualité de référence", volume(r.volumePerDay));
  line(result, "Vendus par jour, toutes qualités", volume(r.totalVolumePerDay));

  const section = (title, body) => el("div", {}, el("h3", {}, title), body);
  return el(
    "tr",
    { class: "detail" },
    el("td", { colspan: String(COLUMNS) }, el("div", { class: "detail-grid" }, section("Coût de craft", craft), section("Vente au Black Market", selling), section("Résultat", result))),
  );
}

function itemRow(r) {
  const pick = el("input", { type: "checkbox", "aria-label": `Ajouter au budget : ${r.name ?? r.itemId} T${r.tier}.${r.enchant}` });
  pick.checked = state.selected.has(r.itemId);
  pick.addEventListener("click", (e) => e.stopPropagation());
  pick.addEventListener("change", () => {
    if (pick.checked) state.selected.add(r.itemId);
    else state.selected.delete(r.itemId);
    renderBudget();
  });

  const flags = [];
  if (r.sale.price === null) flags.push("prix Black Market manquant");
  if (r.cost.total === null) flags.push("prix de matière manquant");
  if (r.stale) flags.push("prix périmé");

  const name = el(
    "div",
    {},
    el("div", { class: "item-name" }, r.name ?? r.itemId),
    el("div", { class: "item-meta" }, el("span", { class: `tier tier-${r.tier}` }, `T${r.tier}.${r.enchant}`), ...(flags.length ? [el("span", { class: "flag" }, flags.join(" · "))] : [])),
  );
  const margin = r.margin === null ? "" : `margin-${marginLevel(r.margin, state.data.config.lowMargin)}`;
  const cell = (label, value, extra = "") => el("td", { class: `num ${extra}`.trim(), "data-label": label }, value);
  const age = el("div", {}, hours(r.worstAgeHours), el("span", { class: "sub-value" }, `Black Market : ${hours(r.sale.ageHours)}`));

  const row = el(
    "tr",
    { class: r.stale ? "row stale" : "row", tabindex: "0", "aria-expanded": String(state.open.has(r.itemId)) },
    el("td", {}, el("div", { class: "pick" }, pick, name)),
    cell("Prix Black Market", money(r.sale.price)),
    cell("Coût de craft", money(r.cost.total)),
    cell("Profit net", money(r.profit), r.profit === null ? "" : margin),
    cell("Marge", r.margin === null ? "–" : percent(r.margin), margin),
    cell("Profit espéré", money(r.expectedProfit)),
    cell("Vendus / jour", el("div", {}, volume(r.volumePerDay), el("span", { class: "sub-value" }, `toutes : ${volume(r.totalVolumePerDay)}`))),
    cell("Âge des prix", age),
  );
  const toggle = () => {
    if (state.open.has(r.itemId)) state.open.delete(r.itemId);
    else state.open.add(r.itemId);
    render();
  };
  row.addEventListener("click", toggle);
  row.addEventListener("keydown", (e) => {
    if (e.target !== row || (e.key !== "Enter" && e.key !== " ")) return;
    e.preventDefault();
    toggle();
  });
  return row;
}

function renderBudget() {
  const chosen = visibleRows().filter((r) => state.selected.has(r.itemId));
  const budget = number("b-budget");
  const plan = budgetPlan(chosen, budget);
  const ready = plan.lines.length > 0 && budget > 0;
  const quantity = plan.lines.reduce((sum, l) => sum + l.quantity, 0);
  $("b-lines").textContent = String(chosen.length);
  $("b-quantity").textContent = ready ? fmt(quantity) : "–";
  $("b-cost").textContent = ready ? fmt(plan.cost) : "–";
  $("b-profit").textContent = ready ? fmt(plan.profit) : "–";
  $("b-expected").textContent = ready ? fmt(plan.expectedProfit) : "–";

  const skipped = chosen.length - plan.lines.length;
  const hints = [];
  if (chosen.length === 0) hints.push("Coche des lignes du tableau et saisis un budget pour estimer les quantités.");
  if (skipped > 0) hints.push(`${skipped} ligne(s) cochée(s) sans prix complet, non comptée(s).`);
  if (chosen.some((r) => r.stale)) hints.push("La sélection contient des prix périmés.");
  $("b-hint").textContent = hints.join(" ");
  $("b-hint").hidden = hints.length === 0;

  const list = $("b-list");
  list.replaceChildren();
  if (!ready) return;
  for (const part of plan.lines) {
    const row = chosen.find((r) => r.itemId === part.itemId);
    line(list, `${part.quantity} × ${row.name ?? row.itemId} T${row.tier}.${row.enchant}`, `profit ${fmt(part.profit)}`);
  }
}

function render() {
  saveView();
  const rows = visibleRows();
  const body = $("rows");
  body.replaceChildren();

  const priced = rows.filter((r) => r.margin !== null);
  const fresh = priced.filter((r) => !r.stale);
  $("count").textContent = `${rows.length} lignes · ${categoryLabel(family())}`;
  $("s-priced").textContent = `${priced.length} / ${rows.length}`;
  $("s-margin").textContent = fresh.length ? percent(Math.max(...fresh.map((r) => r.margin))) : "–";
  $("s-profit").textContent = fresh.length ? fmt(Math.max(...fresh.map((r) => r.profit))) : "–";
  $("f-sort").value = state.sort.key;

  const loading = state.pending.has(family()) && !state.cache.has(family());
  if (loading || rows.length === 0) {
    const text = loading ? "Récupération des prix…" : "Aucune ligne ne correspond à ces filtres.";
    body.append(el("tr", {}, el("td", { colspan: String(COLUMNS), class: "empty" }, text)));
  } else {
    for (const r of rows) {
      body.append(itemRow(r));
      if (state.open.has(r.itemId)) body.append(detailRow(r));
    }
  }
  for (const th of document.querySelectorAll("th[data-sort]")) {
    if (th.dataset.sort === state.sort.key) th.setAttribute("aria-sort", state.sort.dir < 0 ? "descending" : "ascending");
    else th.removeAttribute("aria-sort");
  }
  renderBudget();
}

/** Names and ages read best in ascending order, figures from the largest. */
const firstDirection = (key) => (key === "name" || key === "age" ? 1 : -1);

function onFamilyChange() {
  fillModels();
  state.selected.clear();
  load();
}

function setup(data) {
  state.data = data;
  state.client = new AlbionApiClient({ server: data.server, maxConsecutiveThrottles: 1, maxRetries: 2 });
  const { config } = data;

  const families = [...new Set(data.items.map((i) => i.craftingCategory))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), "fr"));
  fillSelect($("f-family"), families.map((f) => [f, categoryLabel(f)]));
  $("f-family").value = families.includes(config.defaultFamily) ? config.defaultFamily : families[0];
  fillSelect($("p-city"), config.royalCities.map((c) => [c, c]));
  $("p-city").value = config.defaultCraftCity;
  $("p-age").value = String(config.maxAgeHours);
  addChips($("f-tiers"), "t", "t", TIERS, (t) => `T${t}`);
  addChips($("f-enchants"), "e", "e", ENCHANTS, (e) => `.${e}`);
  fillModels();
  for (const id of Object.values(FIELDS)) defaults[id] = readField(id);
  restoreView();

  $("source").textContent = `Serveur Europe · prix demandés à l'Albion Online Data Project à l'ouverture de chaque famille · bonus de Focus ${percent(config.focusBonus)} (estimation)`;

  $("f-family").addEventListener("change", onFamilyChange);
  for (const id of ["p-city", "p-focus", "p-premium", "p-mode", "p-quality"]) $(id).addEventListener("change", recompute);
  const slowRecompute = debounce(recompute, 250);
  for (const id of ["p-fee", "p-flat", "p-loss", "p-age"]) $(id).addEventListener("input", slowRecompute);
  $("f-model").addEventListener("change", render);
  for (const t of TIERS) $(chipId("t", t)).addEventListener("change", render);
  for (const e of ENCHANTS) $(chipId("e", e)).addEventListener("change", render);
  $("b-budget").addEventListener("input", () => {
    saveView();
    renderBudget();
  });
  $("b-clear").addEventListener("click", () => {
    state.selected.clear();
    render();
  });
  $("f-sort").addEventListener("change", () => {
    const key = $("f-sort").value;
    state.sort = { key, dir: firstDirection(key) };
    render();
  });
  for (const th of document.querySelectorAll("th[data-sort]")) {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      state.sort = state.sort.key === key ? { key, dir: -state.sort.dir } : { key, dir: firstDirection(key) };
      render();
    });
  }
  $("reset").addEventListener("click", () => {
    const previous = family();
    writeField("f-family", defaults["f-family"]);
    fillModels();
    for (const [id, value] of Object.entries(defaults)) writeField(id, value);
    state.sort = { key: "margin", dir: -1 };
    state.selected.clear();
    state.open.clear();
    if (family() === previous) recompute();
    else load();
  });
  $("refresh").addEventListener("click", () => load(true));
  setInterval(showState, 60_000);
  setupDrawer();
  load();
}

try {
  const response = await fetch("data/black-market.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(String(response.status));
  setup(await response.json());
} catch (error) {
  console.error(error);
  $("source").textContent = "Les données ne sont pas disponibles pour le moment.";
  $("rows").replaceChildren(el("tr", {}, el("td", { colspan: String(COLUMNS), class: "empty" }, "Les recettes n'ont pas pu être chargées.")));
}
