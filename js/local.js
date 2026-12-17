import { filterRecipes, tagCounts } from "./recipe/filter.js";

// Recipes kept on this device, used while there is no account.
const MINE_KEY = "recetas:mine";

function load() {
  try {
    const list = JSON.parse(localStorage.getItem(MINE_KEY));
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

function store(list) {
  try {
    localStorage.setItem(MINE_KEY, JSON.stringify(list));
  } catch {
    throw new Error("No hay espacio para guardar la receta");
  }
}

function newId() {
  return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

export function listLocal() {
  return load();
}

export function removeLocalMany(ids) {
  store(load().filter((recipe) => !ids.includes(recipe.id)));
}

export function peekMine(filters) {
  const mine = load();
  return { recipes: filterRecipes(mine, filters), tags: tagCounts(mine) };
}

export function peekRecipe(id) {
  const recipe = load().find((item) => item.id === id);
  return recipe ? { recipe, owned: true } : null;
}

export async function getMine(filters) {
  return peekMine(filters);
}

export async function getRecipe(id) {
  return peekRecipe(id);
}

export async function saveRecipe(recipe) {
  const mine = load();
  const now = Date.now();
  const index = mine.findIndex((item) => item.id === recipe.id);
  // Without an account nothing can be published
  const base = { ...recipe, visibility: "private" };
  if (index === -1) {
    const created = { ...base, id: newId(), createdAt: now, updatedAt: now };
    store([created, ...mine]);
    return created;
  }
  const updated = { ...mine[index], ...base, updatedAt: now };
  mine[index] = updated;
  store(mine);
  return updated;
}

export async function removeRecipe(id) {
  removeLocalMany([id]);
}

// Puts back a recipe that was just removed, with its original id and dates.
export async function restoreRecipe(recipe) {
  const mine = load();
  if (mine.some((item) => item.id === recipe.id)) return recipe;
  store([recipe, ...mine]);
  return recipe;
}
