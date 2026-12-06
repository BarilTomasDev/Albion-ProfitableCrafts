import assert from "node:assert/strict";
import { test } from "node:test";
import { extractCraftItems, parseItemNames } from "../src/recipes/extract.ts";
import { hasArtefact, isArtefactId, isReturnable, isTradableRecipe } from "../src/recipes/helpers.ts";
import { serializeRecipes } from "../src/recipes/serialize.ts";

const res = (name: string, count: number, extra: Record<string, string> = {}) => ({
  "@uniquename": name,
  "@count": String(count),
  ...extra,
});

const dump = {
  items: {
    weapon: [
      {
        "@uniquename": "T4_MAIN_SWORD",
        "@tier": "4",
        "@shopcategory": "weapons",
        "@shopsubcategory1": "sword",
        "@craftingcategory": "sword",
        craftingrequirements: {
          "@silver": "0",
          "@time": "1",
          "@craftingfocus": "1286",
          craftresource: [res("T4_METALBAR", 16), res("T4_LEATHER", 8)],
        },
        enchantments: {
          enchantment: [
            {
              "@enchantmentlevel": "1",
              craftingrequirements: {
                "@silver": "0",
                "@time": "1.5",
                "@craftingfocus": "2251",
                craftresource: [
                  res("T4_METALBAR_LEVEL1", 16, { "@enchantmentlevel": "1" }),
                  res("T4_LEATHER_LEVEL1", 8, { "@enchantmentlevel": "1" }),
                ],
              },
            },
            { "@enchantmentlevel": "2" },
          ],
        },
      },
      { "@uniquename": "T2_MAIN_SWORD", "@tier": "2", "@shopcategory": "weapons", craftingrequirements: { craftresource: res("T2_METALBAR", 8) } },
      { "@uniquename": "T4_MAIN_SWORD_TEST", "@tier": "4", "@shopcategory": "weapons", craftingrequirements: { craftresource: res("T4_METALBAR", 8) } },
    ],
    equipmentitem: [
      {
        "@uniquename": "T4_OFF_TOWERSHIELD_UNDEAD",
        "@tier": "4",
        "@shopcategory": "offhands",
        "@craftingcategory": "offhand",
        craftingrequirements: [
          {
            "@time": "0.333",
            "@craftingfocus": "429",
            craftresource: [res("T4_PLANKS", 4), res("T4_METALBAR", 4), res("T4_ARTEFACT_OFF_TOWERSHIELD_UNDEAD", 1, { "@maxreturnamount": "0" })],
          },
          {
            "@time": "0.333",
            "@craftingfocus": "429",
            craftresource: [res("T4_PLANKS", 4), res("T4_METALBAR", 4), res("T4_ARTEFACT_TOKEN_FAVOR_1", 1, { "@maxreturnamount": "0" })],
          },
        ],
      },
      {
        "@uniquename": "T4_CAPEITEM_FW_THETFORD",
        "@tier": "4",
        "@shopcategory": "capes",
        craftingrequirements: { craftresource: [res("T4_CAPE", 1, { "@maxreturnamount": "0" }), res("QUESTITEM_TOKEN_ROYAL_T4", 1, { "@maxreturnamount": "0" })] },
      },
      { "@uniquename": "T4_MOUNT_HORSE", "@tier": "4", "@shopcategory": "mounts", craftingrequirements: { craftresource: res("T4_LEATHER", 4) } },
      { "@uniquename": "T4_NO_RECIPE", "@tier": "4", "@shopcategory": "armors" },
    ],
  },
};

test("extracts base items and enchanted variants with market ids", () => {
  const { items, counts } = extractCraftItems(dump);
  const ids = items.map((i) => i.id);
  assert.deepEqual(ids, [
    "T4_CAPEITEM_FW_THETFORD",
    "T4_MAIN_SWORD",
    "T4_MAIN_SWORD@1",
    "T4_OFF_TOWERSHIELD_UNDEAD",
  ]);
  assert.equal(counts.baseItems, 3);
  assert.equal(counts.variants, 2);
  assert.equal(counts.skippedVariants, 1);
});

test("filters tier, excluded ids, non-gear categories and items without recipe", () => {
  const ids = extractCraftItems(dump).items.map((i) => i.id);
  for (const out of ["T2_MAIN_SWORD", "T4_MAIN_SWORD_TEST", "T4_MOUNT_HORSE", "T4_NO_RECIPE"]) {
    assert.ok(!ids.includes(out), out);
  }
});

test("enchanted recipe uses suffixed ingredient ids and its own focus cost", () => {
  const item = extractCraftItems(dump).items.find((i) => i.id === "T4_MAIN_SWORD@1");
  assert.ok(item);
  assert.equal(item.enchant, 1);
  assert.equal(item.base, "T4_MAIN_SWORD");
  assert.equal(item.craftingCategory, "sword");
  const [recipe] = item.recipes;
  assert.ok(recipe);
  assert.equal(recipe.focus, 2251);
  assert.equal(recipe.time, 1.5);
  assert.deepEqual(recipe.inputs.map((i) => i.id), ["T4_METALBAR_LEVEL1@1", "T4_LEATHER_LEVEL1@1"]);
});

test("keeps one recipe per alternative and flags artefacts and non-returnable inputs", () => {
  const item = extractCraftItems(dump).items.find((i) => i.id === "T4_OFF_TOWERSHIELD_UNDEAD");
  assert.ok(item);
  assert.equal(item.recipes.length, 2);
  const [artefact] = item.recipes;
  assert.ok(artefact);
  assert.equal(hasArtefact(artefact), true);
  const art = artefact.inputs.find((i) => isArtefactId(i.id));
  assert.ok(art);
  assert.equal(isReturnable(art), false);
  const planks = artefact.inputs.find((i) => i.id === "T4_PLANKS");
  assert.ok(planks);
  assert.equal(isReturnable(planks), true);
});

test("marks recipes with quest tokens as not tradable", () => {
  const item = extractCraftItems(dump).items.find((i) => i.id === "T4_CAPEITEM_FW_THETFORD");
  const recipe = item?.recipes[0];
  assert.ok(recipe);
  assert.equal(isTradableRecipe(recipe), false);
  assert.equal(extractCraftItems(dump).counts.withUntradableInput, 1);
});

test("resolves names and falls back to the base name for variants", () => {
  const names = parseItemNames("   1: T4_MAIN_SWORD     : Adept's Broadsword\n   2: T4_PLANKS    : Pine Planks\n");
  const { items } = extractCraftItems(dump, { names });
  assert.equal(items.find((i) => i.id === "T4_MAIN_SWORD")?.name, "Adept's Broadsword");
  assert.equal(items.find((i) => i.id === "T4_MAIN_SWORD@1")?.name, "Adept's Broadsword");
  assert.equal(items.find((i) => i.id === "T4_OFF_TOWERSHIELD_UNDEAD")?.name, null);
});

test("reads the highest reachable quality, five when absent", () => {
  const withTool = {
    items: {
      weapon: [
        { "@uniquename": "T5_2H_TOOL_PICK", "@tier": "5", "@shopcategory": "gathering", "@maxqualitylevel": "1", craftingrequirements: { craftresource: res("T5_METALBAR", 4) } },
        { "@uniquename": "T5_MAIN_SWORD", "@tier": "5", "@shopcategory": "weapons", craftingrequirements: { craftresource: res("T5_METALBAR", 4) } },
      ],
    },
  };
  const items = extractCraftItems(withTool).items;
  assert.equal(items.find((i) => i.id === "T5_2H_TOOL_PICK")?.maxQuality, 1);
  assert.equal(items.find((i) => i.id === "T5_MAIN_SWORD")?.maxQuality, 5);
});

test("rejects an unexpected dump", () => {
  assert.throws(() => extractCraftItems({}), /Unexpected dump format/);
});

test("serialized output is valid JSON with one item per line", () => {
  const { items, counts } = extractCraftItems(dump);
  const text = serializeRecipes({ schema: 1, source: { repo: "r", sha: "s", date: null }, counts, items });
  const parsed = JSON.parse(text) as { items: unknown[]; schema: number };
  assert.equal(parsed.items.length, items.length);
  assert.equal(parsed.schema, 1);
  assert.equal(text.trimEnd().split("\n").length, items.length + 2);
});

const refinedDump = {
  items: {
    simpleitem: [
      {
        "@uniquename": "T4_PLANKS",
        "@tier": "4",
        "@shopcategory": "crafting",
        "@shopsubcategory1": "refinedresources",
        "@shopsubcategory2": "planks",
        "@craftingcategory": "wood",
        craftingrequirements: [
          { "@silver": "0", "@time": "0.04167", "@craftingfocus": "54", "@amountcrafted": "1", craftresource: [res("T4_WOOD", 2), res("T3_PLANKS", 1)] },
          {
            "@silver": "0",
            "@time": "0.04167",
            "@craftingfocus": "54",
            "@amountcrafted": "1",
            craftresource: [res("T4_WOOD", 1), res("T1_FACTION_FOREST_TOKEN_1", 1), res("T3_PLANKS", 1)],
          },
        ],
      },
      { "@uniquename": "T4_PLANKS_LEVEL1", "@tier": "4", "@shopsubcategory1": "refinedresources", craftingrequirements: { craftresource: res("T4_WOOD_LEVEL1", 2) } },
      { "@uniquename": "T2_PLANKS", "@tier": "2", "@shopsubcategory1": "refinedresources", craftingrequirements: { craftresource: res("T2_WOOD", 1) } },
      { "@uniquename": "T4_WOOD", "@tier": "4", "@shopsubcategory1": "rawresources" },
    ],
  },
};

test("extracts refined resources as normal-quality items of their raw resource category", () => {
  const { items } = extractCraftItems(refinedDump);
  assert.deepEqual(items.map((i) => i.id), ["T2_PLANKS", "T4_PLANKS"]);
  const planks = items.find((i) => i.id === "T4_PLANKS");
  assert.ok(planks);
  assert.equal(planks.craftingCategory, "wood");
  assert.equal(planks.shopCategory, "refinedresources");
  assert.equal(planks.maxQuality, 1);
  assert.equal(planks.recipes.length, 2);
  assert.deepEqual(planks.recipes[0]?.inputs, [{ id: "T4_WOOD", count: 2 }, { id: "T3_PLANKS", count: 1 }]);
  assert.equal(planks.recipes[0]?.focus, 54);
});

test("refined resources can be left out", () => {
  assert.deepEqual(extractCraftItems(refinedDump, { refined: false }).items, []);
});

test("refined resources start from tier 2 so a refining chain is complete, unless a floor is set", () => {
  assert.ok(extractCraftItems(refinedDump).items.some((i) => i.id === "T2_PLANKS"));
  assert.deepEqual(extractCraftItems(refinedDump, { refinedMinTier: 3 }).items.map((i) => i.id), ["T4_PLANKS"]);
});
