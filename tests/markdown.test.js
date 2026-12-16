import test from "node:test";
import assert from "node:assert/strict";
import { parseMarkdown, serializeMarkdown, parseDuration, formatDuration } from "../js/recipe/markdown.js";

const SAMPLE = `---
title: Chili sin carne
servings: 16
time: 1 h 30 min
tags: [vegano, plato principal]
source: https://ejemplo.com/chili
---

Receta que sustituye la carne por lentejas. Se sirve con arroz o pan.

## Ingredientes

- 1000 g black beans, dried
- 1000 g beluga lentils, dried
- 8 cans diced tomatoes

### Para servir

- 2 limes

## Pasos

1. Remojar las alubias la noche anterior.
2. Cocer las lentejas 20 minutos.

## Notas

Se conserva 4 días en la nevera.
`;

test("parses the sample recipe", () => {
  const { recipe, warnings } = parseMarkdown(SAMPLE);
  assert.deepEqual(warnings, []);
  assert.equal(recipe.title, "Chili sin carne");
  assert.equal(recipe.servings, 16);
  assert.equal(recipe.minutes, 90);
  assert.deepEqual(recipe.tags, ["vegano", "plato principal"]);
  assert.equal(recipe.sourceUrl, "https://ejemplo.com/chili");
  assert.equal(recipe.description, "Receta que sustituye la carne por lentejas. Se sirve con arroz o pan.");
  assert.equal(recipe.ingredients.length, 2);
  assert.equal(recipe.ingredients[0].title, null);
  assert.equal(recipe.ingredients[0].items.length, 3);
  assert.equal(recipe.ingredients[1].title, "Para servir");
  assert.deepEqual(recipe.steps[0].items, ["Remojar las alubias la noche anterior.", "Cocer las lentejas 20 minutos."]);
  assert.equal(recipe.notes, "Se conserva 4 días en la nevera.");
});

test("serialize then parse gives the same recipe", () => {
  const first = parseMarkdown(SAMPLE).recipe;
  const text = serializeMarkdown(first);
  const second = parseMarkdown(text).recipe;
  assert.deepEqual(second, first);
  assert.equal(serializeMarkdown(second), text);
});

test("serialized text matches the documented format", () => {
  const text = serializeMarkdown(parseMarkdown(SAMPLE).recipe);
  assert.equal(text, SAMPLE);
});

test("works without frontmatter and with english headings", () => {
  const { recipe } = parseMarkdown(`# Pancakes

Fluffy ones.

## Ingredients
* 2 cups flour
* 1 1/2 cups milk

## Directions
1. Mix everything.
2. Cook on a hot pan.
`);
  assert.equal(recipe.title, "Pancakes");
  assert.equal(recipe.description, "Fluffy ones.");
  assert.equal(recipe.ingredients[0].items.length, 2);
  assert.equal(recipe.steps[0].items.length, 2);
});

test("checkboxes, bold marks and links are cleaned", () => {
  const { recipe } = parseMarkdown(`# Test

## Ingredientes
- [ ] **2** huevos
- [x] 1 taza de [harina](http://x.com)
`);
  assert.deepEqual(recipe.ingredients[0].items, ["2 huevos", "1 taza de harina"]);
});

test("steps without list marks become one step per paragraph and wrapped lines join", () => {
  const { recipe } = parseMarkdown(`# Test

## Pasos
1. Mezclar todo
   hasta que quede liso.
2. Hornear.
`);
  assert.deepEqual(recipe.steps[0].items, ["Mezclar todo hasta que quede liso.", "Hornear."]);
});

test("unknown sections go to the notes and warn", () => {
  const { recipe, warnings } = parseMarkdown(`# Test

## Ingredientes
- 1 huevo

## Pasos
1. Freír.

## Variantes
Con queso.
`);
  assert.match(recipe.notes, /Variantes/);
  assert.match(recipe.notes, /Con queso\./);
  assert.ok(warnings.some((warning) => warning.includes("no se reconocieron")));
});

test("warns about missing parts and images", () => {
  const { warnings } = parseMarkdown("![foto](a.jpg)\n\nsolo texto");
  assert.ok(warnings.includes("La receta no tiene título"));
  assert.ok(warnings.includes("No se encontraron ingredientes"));
  assert.ok(warnings.includes("No se encontraron pasos"));
  assert.ok(warnings.includes("Las imágenes del archivo no se importan"));
});

test("windows line endings", () => {
  const { recipe } = parseMarkdown(SAMPLE.replace(/\n/g, "\r\n"));
  assert.equal(recipe.title, "Chili sin carne");
  assert.equal(recipe.ingredients[0].items.length, 3);
});

test("durations", () => {
  assert.equal(parseDuration("1h 30m"), 90);
  assert.equal(parseDuration("45"), 45);
  assert.equal(parseDuration("1:30"), 90);
  assert.equal(parseDuration("2 horas"), 120);
  assert.equal(parseDuration("1 hora 15 minutos"), 75);
  assert.equal(parseDuration("20 min"), 20);
  assert.equal(parseDuration("rápido"), null);
  assert.equal(formatDuration(90), "1 h 30 min");
  assert.equal(formatDuration(45), "45 min");
  assert.equal(formatDuration(120), "2 h");
});
