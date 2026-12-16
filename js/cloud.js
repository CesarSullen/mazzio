import { apiFetch, apiUpload, apiBlob, apiBeaconDelete } from "./http.js";
import { filterRecipes, tagCounts } from "./recipe/filter.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// How long a deleted recipe can still be brought back
const UNDO_MS = 6500;

// Server recipes use null where the screens expect empty text
function fromApi(recipe) {
  return { ...recipe, sourceUrl: recipe.sourceUrl ?? "", imageUrl: recipe.imageUrl ?? "", thumbUrl: recipe.thumbUrl ?? "" };
}

const pendingDeletes = new Map();

let feedTags = [];

export async function getFeed({ q = "", tag = "", before = "" } = {}) {
  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (tag) params.set("tag", tag);
  if (before) params.set("before", before);
  const query = params.size ? `?${params}` : "";

  const data = await apiFetch(`/recipes${query}`);
  const recipes = data.items.map(fromApi);
  // Chips come from the unfiltered first page, so they do not vanish while filtering
  if (!q.trim() && !tag && !before) feedTags = tagCounts(recipes);
  return { recipes, tags: feedTags, next: data.next };
}

export async function getMine(filters) {
  const data = await apiFetch("/recipes/mine");
  const mine = data.items.map(fromApi).filter((recipe) => !pendingDeletes.has(recipe.id));
  return { recipes: filterRecipes(mine, filters), tags: tagCounts(mine) };
}

export async function getRecipe(id) {
  if (!UUID.test(id) || pendingDeletes.has(id)) return null;
  try {
    const recipe = fromApi(await apiFetch(`/recipes/${id}`));
    return { recipe, owned: recipe.owned };
  } catch (error) {
    if (error.status === 404) return null;
    throw error;
  }
}

async function dataUrlToBlob(url) {
  return (await fetch(url)).blob();
}

// Photos picked in the editor are data URLs until the recipe is saved
async function uploadPhotos(recipe) {
  if (!recipe.imageUrl?.startsWith("data:")) return { imageUrl: recipe.imageUrl, thumbUrl: recipe.thumbUrl, uploaded: false };
  const form = new FormData();
  form.append("image", await dataUrlToBlob(recipe.imageUrl), "image.jpg");
  if (recipe.thumbUrl?.startsWith("data:")) form.append("thumb", await dataUrlToBlob(recipe.thumbUrl), "thumb.jpg");
  const urls = await apiUpload("/upload", form);
  return { imageUrl: urls.imageUrl, thumbUrl: urls.thumbUrl ?? "", uploaded: true };
}

export async function saveRecipe(recipe) {
  const photos = await uploadPhotos(recipe);
  const body = {
    title: recipe.title,
    description: recipe.description,
    servings: recipe.servings,
    minutes: recipe.minutes,
    tags: recipe.tags,
    ingredients: recipe.ingredients,
    steps: recipe.steps,
    notes: recipe.notes,
    sourceUrl: recipe.sourceUrl,
    imageUrl: photos.imageUrl || null,
    thumbUrl: photos.thumbUrl || null,
    visibility: recipe.visibility,
  };
  const existing = UUID.test(recipe.id ?? "");
  try {
    return fromApi(await apiFetch(existing ? `/recipes/${recipe.id}` : "/recipes", { method: existing ? "PUT" : "POST", body }));
  } catch (error) {
    // The photo is already stored, so it is discarded when the recipe is rejected
    if (photos.uploaded) apiFetch("/upload", { method: "DELETE", body: { imageUrl: photos.imageUrl, thumbUrl: photos.thumbUrl || null } }).catch(() => {});
    throw error;
  }
}

async function commitDelete(id) {
  pendingDeletes.delete(id);
  try {
    await apiFetch(`/recipes/${id}`, { method: "DELETE" });
  } catch {}
}

// The real delete waits for the undo window, so the photos are still there if it is undone
export async function removeRecipe(id) {
  pendingDeletes.set(id, setTimeout(() => commitDelete(id), UNDO_MS));
}

export async function restoreRecipe(recipe) {
  const timer = pendingDeletes.get(recipe.id);
  if (timer) {
    clearTimeout(timer);
    pendingDeletes.delete(recipe.id);
    return recipe;
  }
  return saveRecipe({ ...recipe, id: undefined });
}

// Called when the page closes before the undo window ended
export function flushPendingDeletes() {
  pendingDeletes.forEach((timer, id) => {
    clearTimeout(timer);
    apiBeaconDelete(`/recipes/${id}`);
  });
  pendingDeletes.clear();
}

export async function copyToMine(id) {
  return fromApi(await apiFetch(`/recipes/${id}/save`, { method: "POST" }));
}

export async function reportRecipe(id, reason = "") {
  await apiFetch("/reports", { method: "POST", body: { recipeId: id, reason } });
}

export async function importFromUrl(url) {
  return apiFetch("/import/url", { method: "POST", body: { url } });
}

export function fetchRemoteImage(url) {
  return apiBlob("/import/image", { url });
}
