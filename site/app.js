import { HistoryBook, isReliable, verifyRoutes } from "./engine/calc/liquidity.js";
import { PriceBook } from "./engine/calc/price-book.js";
import { QUALITY_BONUS_PRESETS } from "./engine/calc/quality.js";
import { SCENARIOS, bestPerKey } from "./engine/calc/ranking.js";
import { AlbionApiClient } from "./engine/api/client.js";
import { MARKET_CITIES, SELL_CITIES, computeRoutes, defaultParams, refiningTable, selectScope } from "./engine/calc/routes.js";
import { decodeHistory, decodePrices } from "./engine/site/snapshot.js";

const CATEGORY_LABELS = {
  tools: "Outils",
  gatherergear: "Tenues de récolte",
  bag: "Sacs",
  cape: "Capes",
  sword: "Épées",
  bow: "Arcs",
  crossbow: "Arbalètes",
  dagger: "Dagues",
  axe: "Haches",
  hammer: "Marteaux",
  mace: "Masses",
  spear: "Lances",
  quarterstaff: "Bâtons",
  knuckles: "Poings",
  firestaff: "Bâtons de feu",
  froststaff: "Bâtons de givre",
  holystaff: "Bâtons sacrés",
  arcanestaff: "Bâtons arcaniques",
  cursestaff: "Bâtons maudits",
  naturestaff: "Bâtons de nature",
  shapeshifterstaff: "Bâtons de métamorphe",
  offhand: "Mains gauches",
  plate_armor: "Armures de plaques",
  plate_helmet: "Casques de plaques",
  plate_shoes: "Bottes de plaques",
  leather_armor: "Armures de cuir",
  leather_helmet: "Capuches de cuir",
  leather_shoes: "Bottes de cuir",
  cloth_armor: "Robes",
  cloth_helmet: "Capuches de tissu",
  cloth_shoes: "Sandales",
  wood: "Raffinage : planches",
  ore: "Raffinage : barres de métal",
  hide: "Raffinage : cuir",
  fiber: "Raffinage : tissu",
  rock: "Raffinage : pierre taillée",
};

const SCENARIO_LABELS = {
  free: "Libre",
  "one-buy-city": "Une seule ville d'achat",
  "buy-where-you-craft": "Achat dans la ville de craft",
  "one-city": "Tout dans une ville",
};

const PRESET_LABELS = { none: "Aucun (0)", mid: "Moyen (500)", max: "Maximum (1 000)" };

const NO_CATEGORY = "__none";
const $ = (id) => document.getElementById(id);
const fmt = (n) => Math.round(n).toLocaleString("fr-FR");
const categoryLabel = (c) => CATEGORY_LABELS[c] ?? (c ? c.replaceAll("_", " ") : "Autre");

function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  for (const child of children) node.append(child);
  return node;
}

function fillSelect(select, options) {
  for (const [value, label] of options) select.append(el("option", { value }, label));
}

const TIERS = [4, 5, 6, 7, 8];
const CONFIDENCES = ["A", "B", "C"];
const REFINING_CATEGORIES = new Set(["wood", "ore", "hide", "fiber", "rock"]);
/** The Black Market sits in Caerleon: avoiding the city avoids both. */
const CAERLEON_MARKETS = ["Caerleon", "Black Market"];

const chipId = (group, name) => `${group}-${String(name).replaceAll(" ", "-")}`;

/** Toggle buttons for a list of values, all on by default and kept in the address like the other fields. */
function addChips(container, group, names, labelOf = (name) => name) {
  for (const name of names) {
    const id = chipId(group, name);
    const input = el("input", { id, type: "checkbox" });
    input.checked = true;
    container.append(el("label", { class: "chip" }, input, el("span", {}, labelOf(name))));
    FIELDS[`${group}.${name}`] = id;
  }
}

const checkedNames = (group, names) => names.filter((name) => $(chipId(group, name)).checked);

/** With Caerleon avoided its chips are off and locked; `clear` also resets their value. */
function syncAvoid(clear) {
  const on = $("p-nocaerleon").checked;
  for (const [group, names] of [["b", MARKET_CITIES], ["c", MARKET_CITIES], ["s", SELL_CITIES]]) {
    for (const name of names) {
      if (!CAERLEON_MARKETS.includes(name)) continue;
      const input = $(chipId(group, name));
      if (clear) input.checked = !on;
      input.disabled = on;
    }
  }
}

/** Page fields kept in the address, so a view can be shared or restored. */
const FIELDS = {
  premium: "p-premium",
  quality: "p-quality",
  age: "p-age",
  station: "p-station",
  fee: "p-fee",
  daily: "p-daily",
  transport: "p-transport",
  trip: "p-trip",
  depth: "p-depth",
  nocaerleon: "p-nocaerleon",
  q: "f-search",
  cat: "f-category",
  type: "f-type",
  mode: "f-mode",
  minprofit: "f-minprofit",
  minmargin: "f-minmargin",
  mincrafts: "f-mincrafts",
  all: "f-all",
  move: "f-scenario",
};
const defaults = {};

const readField = (id) => ($(id).type === "checkbox" ? ($(id).checked ? "1" : "0") : $(id).value);

function saveView() {
  const params = new URLSearchParams();
  for (const [key, id] of Object.entries(FIELDS)) {
    const value = readField(id);
    if (value !== defaults[id]) params.set(key, value);
  }
  if (state.sort.key !== "dailyProfit" || state.sort.dir !== -1) params.set("sort", `${state.sort.key}:${state.sort.dir}`);
  const hash = params.toString();
  history.replaceState(null, "", hash ? `#${hash}` : location.pathname + location.search);
}

function restoreView() {
  const params = new URLSearchParams(location.hash.slice(1));
  for (const [key, id] of Object.entries(FIELDS)) {
    const wanted = params.get(key);
    if (wanted === null) continue;
    if ($(id).type === "checkbox") $(id).checked = wanted === "1";
    else {
      $(id).value = wanted;
      if ($(id).value !== wanted) $(id).value = defaults[id];
    }
  }
  const [key, dir] = (params.get("sort") ?? "").split(":");
  if (["name", "profit", "margin", "quantity", "dailyProfit", "ageHours"].includes(key ?? "") && (dir === "1" || dir === "-1")) state.sort = { key, dir: Number(dir) };
}

const state = {
  snapshot: null,
  scope: [],
  /** Refined resources of every tier, which a route may craft instead of buying. */
  refining: new Map(),
  prices: [],
  history: null,
  /** Verified, reliable routes for the current calculation parameters. */
  /** Moment the prices are valued at: the snapshot, then the last refresh. */
  now: 0,
  refreshed: null,
  reliable: [],
  /** Rows currently shown, in order. */
  rows: [],
  sort: { key: "dailyProfit", dir: -1 },
  open: new Set(),
};

const number = (id, fallback = 0) => {
  const value = Number($(id).value);
  return Number.isFinite(value) && value >= 0 ? value : fallback;
};

const feeId = (city) => `fee-${city.replaceAll(" ", "-")}`;

/** Fees typed for single crafting cities; an empty field keeps the general fee. */
function cityFees() {
  const fees = {};
  for (const city of MARKET_CITIES) {
    const text = $(feeId(city)).value.trim();
    const value = Number(text);
    if (text !== "" && Number.isFinite(value) && value >= 0) fees[city] = value;
  }
  return fees;
}

/** Runs the engine on the snapshot with the parameters of the page. */
function recompute() {
  const started = performance.now();
  const params = {
    ...defaultParams,
    premium: $("p-premium").checked,
    qualityBonus: QUALITY_BONUS_PRESETS[$("p-quality").value],
    stationFeePerCraft: number("p-station"),
    stationFeePer100Nutrition: number("p-fee"),
    stationFeeByCity: cityFees(),
    dailyBonus: number("p-daily") / 100,
    transportCostPerLeg: number("p-transport"),
    craftsPerTrip: Math.max(1, number("p-trip", 50)),
    sourcing: "both",
    maxDepth: Number($("p-depth").value),
    buyCities: checkedNames("b", MARKET_CITIES),
    craftCities: checkedNames("c", MARKET_CITIES),
    sellCities: checkedNames("s", SELL_CITIES),
  };
  const book = new PriceBook(state.prices, state.now, Number($("p-age").value));
  const routes = computeRoutes(state.scope, book, state.snapshot.bonuses, params, state.refining);
  const verified = verifyRoutes(routes.filter((r) => r.profit > 0), state.history);
  state.reliable = verified.filter(isReliable);
  $("status").textContent = `${routes.length.toLocaleString("fr-FR")} combinaisons calculées en ${Math.round(performance.now() - started)} ms`;
  render();
}

/** Profit per craft on the conservative price, divided by what one craft costs. */
function marginOf(r) {
  const spent = r.netRevenue - r.profit;
  return spent > 0 ? r.check.anchoredProfit / spent : 0;
}

const csvCell = (value) => {
  const text = String(value ?? "");
  return /[";\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
};

/** Semicolon-separated file, which French spreadsheet software opens directly. */
function exportCsv() {
  const header = ["Item", "Tier", "Catégorie", "Achat", "Fabrication des ingrédients", "Craft", "Vente", "Mode de vente", "Profit par craft", "Marge (%)", "Crafts par jour", "Profit par jour", "Confiance", "Âge des prix (h)"];
  const lines = state.rows.map((r) =>
    [
      r.name ?? r.itemId,
      r.tier,
      categoryLabel(r.category),
      r.buyCities.join(" + "),
      r.madeCities.join(" + "),
      r.craftCity,
      r.sellCity,
      r.sellMode === "instant" ? "instantané" : "ordre de vente",
      Math.round(r.check.anchoredProfit),
      (marginOf(r) * 100).toFixed(1),
      r.check.realisticQty,
      Math.round(r.check.realisticProfit),
      r.check.confidence,
      Math.round(r.worstAgeHours),
    ]
      .map(csvCell)
      .join(";"),
  );
  const blob = new Blob(["\uFEFF" + [header.join(";"), ...lines].join("\r\n") + "\r\n"], { type: "text/csv;charset=utf-8" });
  const link = el("a", { href: URL.createObjectURL(blob), download: "routes-craft.csv" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** Cap on the table when every route of every item is listed. */
const MAX_ALL_ROWS = 400;

function currentRows() {
  const search = $("f-search").value.trim().toLowerCase();
  const category = $("f-category").value;
  const tiers = new Set(TIERS.filter((t) => $(chipId("t", t)).checked));
  const confidences = new Set(CONFIDENCES.filter((c) => $(chipId("k", c)).checked));
  const type = $("f-type").value;
  const mode = $("f-mode").value;
  const minProfit = number("f-minprofit");
  const minMargin = number("f-minmargin");
  const minCrafts = number("f-mincrafts");
  const scenario = SCENARIOS.find((s) => s.name === $("f-scenario").value) ?? SCENARIOS[0];

  const matches = state.reliable.filter(
    (r) =>
      scenario.match(r) &&
      (!search || (r.name ?? r.itemId).toLowerCase().includes(search)) &&
      (!category || (r.category ?? NO_CATEGORY) === category) &&
      tiers.has(r.tier) &&
      confidences.has(r.check.confidence) &&
      (!type || (type === "refine") === REFINING_CATEGORIES.has(r.category)) &&
      (!mode || r.sellMode === mode) &&
      r.check.anchoredProfit >= minProfit &&
      marginOf(r) * 100 >= minMargin &&
      r.check.realisticQty >= minCrafts,
  );
  // One line per item (its best remaining route), unless every route is asked for.
  const all = $("f-all").checked;
  const rows = all ? [...matches] : [...bestPerKey(matches, (r) => r.itemId, (r) => r.check.realisticProfit).values()];
  const value = {
    name: (r) => r.name ?? "",
    profit: (r) => r.check.anchoredProfit,
    margin: (r) => marginOf(r),
    quantity: (r) => r.check.realisticQty,
    dailyProfit: (r) => r.check.realisticProfit,
    ageHours: (r) => r.worstAgeHours,
  }[state.sort.key];
  const { dir } = state.sort;
  rows.sort((a, b) => (state.sort.key === "name" ? dir * value(a).localeCompare(value(b), "fr") : dir * (value(a) - value(b))));
  return all ? rows.slice(0, MAX_ALL_ROWS) : rows;
}

/** One ingredient line; an ingredient that is crafted lists its own inputs below it. */
function addMaterial(list, m) {
  const name = state.snapshot.names[m.id] ?? m.id;
  const how = m.via ? `fabriqué à ${m.via.craftCity}, retour ${(m.via.returnRate * 100).toFixed(1)} %` : m.city;
  list.append(el("li", {}, el("span", {}, `${m.count} × ${name} (${how})`), el("span", {}, fmt(m.count * m.unitPrice))));
  if (!m.via) return;
  const inner = el("ul", { class: "nested" });
  for (const step of m.via.steps) addMaterial(inner, step);
  list.append(el("li", { class: "nested-item" }, inner));
}

/** Every item id a line depends on, the ingredients of crafted ones included. */
function collectIds(m, into) {
  into.add(m.id);
  if (m.via) for (const step of m.via.steps) collectIds(step, into);
}

function detailRow(r) {
  const materials = el("ul");
  for (const m of r.materials) addMaterial(materials, m);
  const mix = el("ul");
  for (const q of r.qualityMix) {
    mix.append(el("li", {}, el("span", {}, `Qualité ${q.quality} · ${(q.share * 100).toFixed(1)} %`), el("span", {}, fmt(q.price))));
  }
  const facts = el("ul");
  const add = (label, value) => facts.append(el("li", {}, el("span", {}, label), el("span", {}, value)));
  add("Retour de ressources", `${(r.returnRate * 100).toFixed(1)} %`);
  add("Coût des matériaux", fmt(r.materialsCost));
  add("Frais de station", fmt(r.stationFee));
  if (r.flags.includes("station-fee-unknown")) add("Frais de station", "valeur d'item inconnue, non comptés");
  add("Transport par craft", fmt(r.transportCost));
  add("Déplacements", String(r.legs));
  add("Vendu par jour (toutes qualités)", fmt(r.check.totalVolumePerDay));
  const section = (title, body) => el("div", {}, el("h3", {}, title), body);
  return el(
    "tr",
    { class: "detail" },
    el("td", { colspan: "7" }, el("div", { class: "detail-grid" }, section("Matériaux", materials), section("Prix de vente par qualité", mix), section("Détails", facts))),
  );
}

function render() {
  saveView();
  const rows = currentRows();
  state.rows = rows;
  const body = $("rows");
  body.replaceChildren();
  $("count").textContent = $("f-all").checked ? `${rows.length} routes` : `${rows.length} items`;
  $("s-items").textContent = String(rows.length);
  $("s-craft").textContent = rows.length ? fmt(Math.max(...rows.map((r) => r.check.anchoredProfit))) : "–";
  $("s-day").textContent = rows.length ? fmt(Math.max(...rows.map((r) => r.check.realisticProfit))) : "–";
  $("f-sort").value = state.sort.key;
  if (rows.length === 0) {
    body.append(el("tr", {}, el("td", { colspan: "7", class: "empty" }, "Aucune route ne correspond à ces filtres.")));
  }
  for (const r of rows) {
    const path = el(
      "div",
      { class: "path" },
      el("span", { class: "buy" }, r.buyCities.join(", ")),
      ...(r.madeCities.length > 0
        ? [el("span", { class: "arrow", "aria-hidden": "true" }, "→"), el("span", { class: "made", title: "Ingrédients fabriqués dans cette ville avant le craft final" }, `fabrique à ${r.madeCities.join(", ")}`)]
        : []),
      el("span", { class: "arrow", "aria-hidden": "true" }, "→"),
      el("span", { class: "craft" }, r.craftCity),
      el("span", { class: "arrow", "aria-hidden": "true" }, "→"),
      el("span", { class: "sell" }, r.sellCity),
      el("span", { class: "tag" }, r.sellMode === "instant" ? "instantané" : "ordre de vente"),
    );
    const row = el(
      "tr",
      { class: "row", tabindex: "0", "aria-expanded": String(state.open.has(r.id)) },
      el("td", {}, el("div", { class: "item-name" }, r.name ?? r.itemId), el("div", { class: "item-meta" }, el("span", { class: `tier tier-${r.tier}` }, `T${r.tier}`), categoryLabel(r.category))),
      el("td", { class: "path-cell" }, path),
      el("td", { class: "num pos", "data-label": "Profit par craft" }, fmt(r.check.anchoredProfit)),
      el("td", { class: "num", "data-label": "Marge" }, `${(marginOf(r) * 100).toFixed(1)} %`),
      el("td", { class: "num", "data-label": "Crafts par jour" }, fmt(r.check.realisticQty)),
      el("td", { class: "num accent", "data-label": "Profit par jour" }, fmt(r.check.realisticProfit)),
      el("td", { "data-label": "Confiance" }, el("span", { class: `badge ${r.check.confidence}` }, el("b", {}, r.check.confidence), `${Math.round(r.worstAgeHours)} h`)),
    );
    const toggle = () => {
      if (state.open.has(r.id)) state.open.delete(r.id);
      else state.open.add(r.id);
      render();
    };
    row.addEventListener("click", toggle);
    row.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        toggle();
      }
    });
    body.append(row);
    if (state.open.has(r.id)) body.append(detailRow(r));
  }
  for (const th of document.querySelectorAll("th[data-sort]")) {
    if (th.dataset.sort === state.sort.key) th.setAttribute("aria-sort", state.sort.dir < 0 ? "descending" : "ascending");
    else th.removeAttribute("aria-sort");
  }
}

/** How many of the top lines get fresh prices from the public API. */
const REFRESH_LINES = 40;

/**
 * Asks the price API directly, from the browser, for the items and ingredients of the lines
 * on screen, and replaces their prices. The server answers with open cross-origin headers.
 */
async function refreshPrices() {
  const button = $("refresh");
  const lines = state.rows.slice(0, REFRESH_LINES);
  if (lines.length === 0) return;
  const ids = new Set();
  for (const r of lines) {
    ids.add(r.itemId);
    for (const m of r.materials) collectIds(m, ids);
  }
  button.disabled = true;
  $("status").textContent = `Actualisation de ${ids.size} items…`;
  try {
    const client = new AlbionApiClient({ server: "europe", maxConsecutiveThrottles: 1 });
    const fresh = await client.getPrices([...ids].sort(), { locations: [...SELL_CITIES], qualities: [1, 2, 3, 4, 5] });
    const wanted = new Set(ids);
    state.prices = state.prices.filter((p) => !wanted.has(p.itemId)).concat(fresh);
    state.now = Date.now();
    state.refreshed = { at: state.now, items: ids.size };
    showStaleness();
    recompute();
  } catch (error) {
    console.error(error);
    $("status").textContent = "L'API de prix n'a pas répondu ou limite le débit : réessaie dans quelques minutes.";
  } finally {
    button.disabled = false;
  }
}

function showStaleness() {
  const stale = $("stale");
  const pill = $("age-pill");
  const minutes = Math.max(0, Math.round((Date.now() - (state.refreshed?.at ?? state.snapshot.generatedAt)) / 60000));
  pill.textContent = state.refreshed ? `Prix actualisés il y a ${minutes} min` : minutes < 90 ? `Prix d'il y a ${minutes} min` : `Prix d'il y a ${Math.round(minutes / 60)} h`;
  pill.className = `pill ${minutes <= 120 ? "fresh" : "old"}`;
  pill.hidden = false;
  const hours = (Date.now() - state.snapshot.generatedAt) / 3_600_000;
  const time = (t) => new Date(t).toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  if (state.refreshed) {
    stale.textContent = `Prix actualisés à ${time(state.refreshed.at)} pour ${state.refreshed.items} items (matériaux compris) ; les autres items datent de ${Math.round(hours)} h.`;
    stale.hidden = false;
  } else if (hours > 2) {
    stale.textContent = `Ces prix datent de ${Math.round(hours)} h : la mise à jour automatique a peut-être du retard. Utilise « Actualiser les prix affichés » pour interroger l'API directement.`;
    stale.hidden = false;
  }
}

function debounce(fn, ms) {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
}

function setup(snapshot) {
  state.snapshot = snapshot;
  state.now = snapshot.generatedAt;
  state.scope = selectScope(snapshot.items);
  state.refining = refiningTable(snapshot.items);
  state.prices = decodePrices(snapshot.prices);
  state.history = new HistoryBook(decodeHistory(snapshot.history), snapshot.generatedAt);

  const when = new Date(snapshot.generatedAt);
  const minutes = Math.max(0, Math.round((Date.now() - snapshot.generatedAt) / 60000));
  const age = minutes < 90 ? `il y a ${minutes} min` : `il y a ${Math.round(minutes / 60)} h`;
  $("snapshot").textContent = `Serveur Europe · prix du ${when.toLocaleString("fr-FR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} (${age}) · profit après taxes, retour de ressources et volume réellement vendu`;

  fillSelect($("p-quality"), Object.keys(QUALITY_BONUS_PRESETS).map((p) => [p, PRESET_LABELS[p] ?? p]));
  $("p-quality").value = "mid";
  fillSelect($("f-scenario"), SCENARIOS.map((s) => [s.name, SCENARIO_LABELS[s.name] ?? s.name]));
  // Filters list what the table ranks, not the lower tiers kept only for the refining chain.
  const items = state.scope.map((s) => s.item);
  const categories = [...new Set(items.map((i) => i.craftingCategory))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), "fr"));
  fillSelect($("f-category"), categories.map((c) => [c ?? NO_CATEGORY, categoryLabel(c)]));
  addChips($("c-buy"), "b", MARKET_CITIES);
  addChips($("c-craft"), "c", MARKET_CITIES);
  addChips($("c-sell"), "s", SELL_CITIES);
  addChips($("f-tiers"), "t", TIERS, (t) => `T${t}`);
  addChips($("f-conf"), "k", CONFIDENCES, (c) => ({ A: "A · 2 h", B: "B · 6 h", C: "C · plus" })[c]);

  for (const city of MARKET_CITIES) {
    const id = feeId(city);
    $("fee-cities").append(el("label", {}, city, el("input", { id, type: "number", min: "0", step: "10", inputmode: "numeric", placeholder: "général" })));
    FIELDS[`fee.${city}`] = id;
  }
  for (const id of Object.values(FIELDS)) defaults[id] = readField(id);
  restoreView();
  if ($("p-nocaerleon").checked) syncAvoid(true);

  showStaleness();

  const slowRecompute = debounce(recompute, 250);
  for (const id of ["p-premium", "p-quality", "p-age", "p-depth"]) $(id).addEventListener("change", recompute);
  for (const [group, names] of [["b", MARKET_CITIES], ["c", MARKET_CITIES], ["s", SELL_CITIES]]) {
    for (const name of names) $(chipId(group, name)).addEventListener("change", recompute);
  }
  $("p-nocaerleon").addEventListener("change", () => {
    syncAvoid(true);
    recompute();
  });
  for (const id of ["p-fee", "p-station", "p-daily", "p-transport", "p-trip", ...MARKET_CITIES.map(feeId)]) $(id).addEventListener("input", slowRecompute);
  const filterIds = ["f-search", "f-category", "f-scenario", "f-type", "f-mode", "f-minprofit", "f-minmargin", "f-mincrafts", "f-all"];
  for (const id of filterIds) $(id).addEventListener("input", render);
  for (const t of TIERS) $(chipId("t", t)).addEventListener("change", render);
  for (const c of CONFIDENCES) $(chipId("k", c)).addEventListener("change", render);
  $("f-sort").addEventListener("change", () => {
    const key = $("f-sort").value;
    state.sort = { key, dir: key === "name" ? 1 : -1 };
    render();
  });
  $("reset").addEventListener("click", () => {
    for (const [id, value] of Object.entries(defaults)) {
      if ($(id).type === "checkbox") $(id).checked = value === "1";
      else $(id).value = value;
    }
    state.sort = { key: "dailyProfit", dir: -1 };
    state.open.clear();
    syncAvoid(true);
    recompute();
  });
  const setMenu = (open) => {
    document.body.classList.toggle("menu-open", open);
    $("menu").setAttribute("aria-expanded", String(open));
    $("backdrop").hidden = !open;
  };
  $("menu").addEventListener("click", () => setMenu(!document.body.classList.contains("menu-open")));
  $("backdrop").addEventListener("click", () => setMenu(false));
  $("export").addEventListener("click", exportCsv);
  $("refresh").addEventListener("click", refreshPrices);
  for (const th of document.querySelectorAll("th[data-sort]")) {
    th.addEventListener("click", () => {
      const key = th.dataset.sort;
      state.sort = state.sort.key === key ? { key, dir: -state.sort.dir } : { key, dir: key === "name" ? 1 : -1 };
      render();
    });
  }
  recompute();
}

try {
  const response = await fetch("data/snapshot.json", { cache: "no-cache" });
  if (!response.ok) throw new Error(String(response.status));
  setup(await response.json());
} catch (error) {
  console.error(error);
  $("snapshot").textContent = "Les données ne sont pas disponibles pour le moment.";
}
