/** Display helpers shared by the pages. */

export const CATEGORY_LABELS = {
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

export const categoryLabel = (c) => CATEGORY_LABELS[c] ?? (c ? c.replaceAll("_", " ") : "Autre");

export const $ = (id) => document.getElementById(id);

export const fmt = (n) => Math.round(n).toLocaleString("fr-FR");

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === "class") node.className = v;
    else node.setAttribute(k, v);
  }
  for (const child of children) node.append(child);
  return node;
}

export function fillSelect(select, options) {
  for (const [value, label] of options) select.append(el("option", { value }, label));
}

export function debounce(fn, ms) {
  let timer;
  return () => {
    clearTimeout(timer);
    timer = setTimeout(fn, ms);
  };
}

/** On narrow screens the settings panel is a drawer opened from the top bar. */
export function setupDrawer() {
  const setMenu = (open) => {
    document.body.classList.toggle("menu-open", open);
    $("menu").setAttribute("aria-expanded", String(open));
    $("backdrop").hidden = !open;
  };
  $("menu").addEventListener("click", () => setMenu(!document.body.classList.contains("menu-open")));
  $("backdrop").addEventListener("click", () => setMenu(false));
}
