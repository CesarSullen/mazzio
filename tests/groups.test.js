import test from "node:test";
import assert from "node:assert/strict";
import { groupsToText, textToGroups } from "../js/recipe/groups.js";

test("text with group headings becomes groups", () => {
  const groups = textToGroups("2 huevos\n- 1 taza de harina\n\n# Para servir\n2 limones\n");
  assert.deepEqual(groups, [
    { title: null, items: ["2 huevos", "1 taza de harina"] },
    { title: "Para servir", items: ["2 limones"] },
  ]);
});

test("numbers and marks at the start of a step are removed", () => {
  assert.deepEqual(textToGroups("1. Mezclar\n2) Hornear"), [{ title: null, items: ["Mezclar", "Hornear"] }]);
});

test("groups round trip through text", () => {
  const groups = [
    { title: null, items: ["a", "b"] },
    { title: "Salsa", items: ["c"] },
  ];
  assert.deepEqual(textToGroups(groupsToText(groups)), groups);
});

test("empty groups are dropped", () => {
  assert.deepEqual(textToGroups("# Vacío\n# Otro\nx"), [{ title: "Otro", items: ["x"] }]);
});
