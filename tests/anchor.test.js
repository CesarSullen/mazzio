import { test } from "node:test";
import assert from "node:assert/strict";
import { parseIngredient, renderIngredient } from "../js/recipe/ingredient.js";
import { anchorFactor } from "../js/recipe/anchor.js";

const factor = (line, have) => anchorFactor(parseIngredient(line), parseIngredient(have));
const close = (actual, expected) => assert.ok(Math.abs(actual - expected) < 0.001, `${actual} != ${expected}`);

test("same unit gives the plain ratio", () => {
  close(factor("200 g harina", "300 g").factor, 1.5);
  close(factor("200 g harina", "300").factor, 1.5);
  close(factor("2 tazas de leche", "3 tazas").factor, 1.5);
});

test("units of the same kind are converted first", () => {
  close(factor("200 g harina", "0,5 kg").factor, 2.5);
  close(factor("200 g harina", "1 lb").factor, 453.592 / 200);
  close(factor("1 taza de leche", "500 ml").factor, 500 / 236.588);
});

test("counted items take a plain number", () => {
  close(factor("2 huevos", "3").factor, 1.5);
  close(factor("2 dientes de ajo", "3 dientes").factor, 1.5);
  assert.ok(factor("2 huevos", "3 g").error);
});

test("units of another kind or unknown units are refused", () => {
  assert.match(factor("2 tazas de harina", "300 g").error, /convertir g a tazas/);
  assert.ok(factor("200 g harina", "3 cosas").error);
});

test("ingredients without a quantity cannot be anchored", () => {
  assert.ok(factor("sal al gusto", "3").error);
});

test("a range is anchored to its lower end", () => {
  close(factor("2-3 huevos", "4").factor, 2);
});

test("empty, zero and absurd amounts are refused", () => {
  assert.ok(factor("200 g harina", "").error);
  assert.ok(factor("200 g harina", "0").error);
  assert.ok(factor("200 g harina", "abc").error);
  assert.ok(factor("200 g harina", "900 kg").error);
});

test("counted items snap to halves and say so", () => {
  const egg = renderIngredient(parseIngredient("1 huevo"), { factor: 1.4 });
  assert.equal(egg.quantity, "≈1 ½");
  assert.equal(egg.approx, true);
  const half = renderIngredient(parseIngredient("3 huevos"), { factor: 0.5 });
  assert.equal(half.quantity, "1 ½");
  assert.equal(half.approx, false);
  const third = renderIngredient(parseIngredient("1/3 cebolla"), { factor: 2 });
  assert.equal(third.quantity, "⅔");
  assert.equal(third.approx, false);
  const tiny = renderIngredient(parseIngredient("1 huevo"), { factor: 0.2 });
  assert.equal(tiny.quantity, "≈½");
});

test("measured ingredients are never snapped", () => {
  const flour = renderIngredient(parseIngredient("200 g harina"), { factor: 1.4 });
  assert.equal(flour.quantity, "280");
  assert.equal(flour.approx, false);
  assert.equal(renderIngredient(parseIngredient("2 huevos")).approx, false);
});
