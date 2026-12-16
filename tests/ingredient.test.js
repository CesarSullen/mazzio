import test from "node:test";
import assert from "node:assert/strict";
import { parseIngredient, renderIngredient, formatQuantity, renderStep } from "../js/recipe/ingredient.js";

const show = (line, options) => {
  const part = renderIngredient(parseIngredient(line), options);
  return [part.quantity, part.unit, part.name, part.note].filter(Boolean).join("|");
};

test("parses quantity, unit, name and note", () => {
  assert.deepEqual(
    (({ quantity, unit, name, note }) => ({ quantity, unit, name, note }))(parseIngredient("1000 g black beans, dried")),
    { quantity: 1000, unit: "g", name: "black beans", note: "dried" },
  );
});

test("count words are kept as the unit word", () => {
  const item = parseIngredient("8 cans diced tomatoes");
  assert.equal(item.quantity, 8);
  assert.equal(item.unit, null);
  assert.equal(item.unitWord, "cans");
  assert.equal(item.name, "diced tomatoes");
});

test("fractions in every written form", () => {
  assert.equal(parseIngredient("1/2 cup sugar").quantity, 0.5);
  assert.equal(parseIngredient("½ taza de azúcar").quantity, 0.5);
  assert.equal(parseIngredient("1 1/2 cups flour").quantity, 1.5);
  assert.equal(parseIngredient("1½ cups flour").quantity, 1.5);
  assert.equal(parseIngredient("2,5 kg patatas").quantity, 2.5);
  assert.equal(parseIngredient("0.25 l leche").quantity, 0.25);
});

test("ranges", () => {
  const item = parseIngredient("2-3 cloves garlic");
  assert.equal(item.quantity, 2);
  assert.equal(item.quantityMax, 3);
  assert.equal(parseIngredient("2 a 3 dientes de ajo").quantityMax, 3);
});

test("unit glued to the number", () => {
  const item = parseIngredient("200g harina");
  assert.equal(item.quantity, 200);
  assert.equal(item.unit, "g");
  assert.equal(item.name, "harina");
});

test("spanish units and the 'de' that follows", () => {
  const item = parseIngredient("2 cucharadas de aceite de oliva");
  assert.equal(item.unit, "tbsp");
  assert.equal(item.name, "aceite de oliva");
  assert.equal(show("2 cucharadas de aceite de oliva"), "2|cucharadas|de aceite de oliva");
  assert.equal(show("1 taza de leche", { system: "metric" }), "235|ml|de leche");
  assert.equal(show("1 cup of sugar"), "1|cup|of sugar");
});

test("lines without quantity are kept as they are", () => {
  const item = parseIngredient("sal al gusto");
  assert.equal(item.quantity, null);
  assert.equal(item.name, "sal al gusto");
  assert.equal(show("sal al gusto", { factor: 3 }), "sal al gusto");
});

test("name without unit", () => {
  const item = parseIngredient("3 eggs");
  assert.equal(item.quantity, 3);
  assert.equal(item.unit, null);
  assert.equal(item.unitWord, "");
  assert.equal(item.name, "eggs");
});

test("parenthesis after the quantity becomes a note", () => {
  const item = parseIngredient("1 (14 oz) can tomatoes");
  assert.equal(item.quantity, 1);
  assert.equal(item.unitWord, "can");
  assert.equal(item.name, "tomatoes");
  assert.equal(item.note, "14 oz");
});

test("two word unit", () => {
  assert.equal(parseIngredient("4 fl oz milk").unit, "floz");
});

test("scales and keeps readable fractions", () => {
  assert.equal(show("1000 g black beans, dried", { factor: 2 }), "2000|g|black beans|dried");
  assert.equal(show("1 cup sugar", { factor: 0.5 }), "½|cup|sugar");
  assert.equal(show("1 cup sugar", { factor: 1.5 }), "1 ½|cups|sugar");
  assert.equal(show("2 cans corn", { factor: 0.5 }), "1|can|corn");
  assert.equal(show("2-3 tbsp oil", { factor: 2 }), "4-6|tbsp|oil");
});

test("plural follows the shown quantity", () => {
  assert.equal(show("1 taza de leche", { factor: 2 }), "2|tazas|de leche");
  assert.equal(show("2 tazas de leche", { factor: 0.5 }), "1|taza|de leche");
});

test("converts to metric with useful rounding", () => {
  assert.equal(show("1 cup milk", { system: "metric" }), "235|ml|milk");
  assert.equal(show("1 lb beef", { system: "metric" }), "455|g|beef");
  assert.equal(show("2 oz butter", { system: "metric" }), "57|g|butter");
  assert.equal(show("4 cups water", { system: "metric" }), "945|ml|water");
  assert.equal(show("10 cups water", { system: "metric" }), "2,37|l|water");
});

test("converts to US units", () => {
  assert.equal(show("250 ml milk", { system: "us" }), "1|cup|milk");
  assert.equal(show("500 g flour", { system: "us" }), "1,1|lb|flour");
  assert.equal(show("15 ml oil", { system: "us" }), "1|tbsp|oil");
});

test("conversion leaves units without equivalent alone", () => {
  assert.equal(show("2 cans corn", { system: "metric" }), "2|cans|corn");
  assert.equal(show("3 eggs", { system: "us" }), "3|eggs");
  assert.equal(show("200 g flour", { system: "metric" }), "200|g|flour");
});

test("formatQuantity", () => {
  assert.equal(formatQuantity(0.333), "⅓");
  assert.equal(formatQuantity(2.75), "2 ¾");
  assert.equal(formatQuantity(1.999), "2");
  assert.equal(formatQuantity(12.34), "12,3");
  assert.equal(formatQuantity(1234.5), "1235");
  assert.equal(formatQuantity(0.07), "0,07");
});

test("temperatures inside steps", () => {
  assert.equal(renderStep("Hornear a 350°F durante 20 min", { system: "metric" }), "Hornear a 175 °C durante 20 min");
  assert.equal(renderStep("Hornear a 180 °C", { system: "us" }), "Hornear a 356 °F");
  assert.equal(renderStep("Hornear a 180 °C", { system: "metric" }), "Hornear a 180 °C");
  assert.equal(renderStep("Hornear a 350°F", {}), "Hornear a 350°F");
});
