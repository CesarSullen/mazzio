import { parseIngredient } from "./ingredient.js";

function normalize(text) {
  return text.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "");
}

function searchText(recipe) {
  const ingredients = recipe.ingredients.flatMap((group) => group.items.map((item) => parseIngredient(item).name));
  return normalize([recipe.title, ...recipe.tags, ...ingredients].join(" "));
}

export function filterRecipes(recipes, { q = "", tag = "" } = {}) {
  const query = normalize(q.trim());
  return recipes
    .filter((recipe) => !tag || recipe.tags.includes(tag))
    .filter((recipe) => !query || searchText(recipe).includes(query))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export function tagCounts(recipes) {
  const counts = new Map();
  recipes.forEach((recipe) => recipe.tags.forEach((tag) => counts.set(tag, (counts.get(tag) ?? 0) + 1)));
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([tag]) => tag);
}
