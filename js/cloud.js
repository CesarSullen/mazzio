import { apiFetch, apiUpload, apiBlob, apiBeaconDelete } from "./http.js";
import { filterRecipes, tagCounts } from "./recipe/filter.js";
import * as cache from "./cache.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// How long a deleted recipe can still be brought back
const UNDO_MS = 6500;
// Within this time a saved copy is used as it is, without asking the server again
const FRESH_MS = 20000;

// Server recipes use null where the screens expect empty text
function fromApi(recipe) {
  return { ...recipe, sourceUrl: recipe.sourceUrl ?? "", imageUrl: recipe.imageUrl ?? "", thumbUrl: recipe.thumbUrl ?? "" };
}

const pendingDeletes = new Map();

const baseTags = () => cache.readFeed(cache.BASE_FEED)?.tags ?? [];

// A failure with no status means the server was not reached, so the saved copy can answer
const unreachable = (error) => error.status === undefined;

const isFresh = (entry) => entry && Date.now() - entry.at < FRESH_MS;

export function peekFeed({ q = "", tag = "" } = {}) {
  const entry = cache.readFeed(cache.feedKey(q, tag));
  if (entry) return { recipes: entry.recipes, tags: baseTags(), next: entry.next };
  if (!q.trim() && !tag) return null;
  const base = cache.readFeed(cache.BASE_FEED);
  if (!base) return null;
  // Until the server answers, the filter runs over the page that is already here
  return { recipes: filterRecipes(base.recipes, { q, tag }), tags: baseTags(), next: null, provisional: true };
}

export async function getFeed({ q = "", tag = "", before = "", force = false } = {}) {
  const key = cache.feedKey(q, tag);
  const entry = before ? null : cache.readFeed(key);
  if (!force && isFresh(entry)) return { recipes: entry.recipes, tags: baseTags(), next: entry.next };

  const params = new URLSearchParams();
  if (q.trim()) params.set("q", q.trim());
  if (tag) params.set("tag", tag);
  if (before) params.set("before", before);
  const query = params.size ? `?${params}` : "";

  let data;
  try {
    data = await apiFetch(`/recipes${query}`);
  } catch (error) {
    if (entry && unreachable(error)) return { recipes: entry.recipes, tags: baseTags(), next: entry.next, offline: true };
    throw error;
  }
  const recipes = data.items.map(fromApi);
  const next = data.next ?? null;

  if (before) {
    const current = cache.readFeed(key);
    if (current?.next === before) cache.writeFeed(key, { ...current, recipes: [...current.recipes, ...recipes], next });
    return { recipes, tags: baseTags(), next };
  }
  // Chips come from the unfiltered first page, so they do not vanish while filtering
  const tags = !q.trim() && !tag ? tagCounts(recipes) : baseTags();
  cache.writeFeed(key, { at: Date.now(), recipes, next, tags });
  return { recipes, tags, next };
}

function shapeMine(list, filters) {
  const mine = list.filter((recipe) => !pendingDeletes.has(recipe.id));
  return { recipes: filterRecipes(mine, filters), tags: tagCounts(mine) };
}

export function peekMine(filters) {
  const entry = cache.readMine();
  return entry ? shapeMine(entry.recipes, filters) : null;
}

let mineRequest = null;

function fetchMine() {
  mineRequest ??= apiFetch("/recipes/mine")
    .then((data) => {
      const list = data.items.map(fromApi);
      cache.writeMine(list);
      return list;
    })
    .finally(() => {
      mineRequest = null;
    });
  return mineRequest;
}

export async function getMine(filters) {
  const entry = cache.readMine();
  if (!filters?.force && isFresh(entry)) return shapeMine(entry.recipes, filters);
  try {
    return shapeMine(await fetchMine(), filters);
  } catch (error) {
    if (entry && unreachable(error)) return { ...shapeMine(entry.recipes, filters), offline: true };
    throw error;
  }
}

export function peekRecipe(id) {
  if (!UUID.test(id) || pendingDeletes.has(id)) return null;
  const recipe = cache.findRecipe(id);
  return recipe ? { recipe, owned: recipe.owned } : null;
}

export async function getRecipe(id) {
  if (!UUID.test(id) || pendingDeletes.has(id)) return null;
  try {
    const recipe = fromApi(await apiFetch(`/recipes/${id}`));
    cache.rememberRecipe(recipe);
    return { recipe, owned: recipe.owned };
  } catch (error) {
    if (error.status === 404) {
      cache.forget(id);
      return null;
    }
    const saved = unreachable(error) ? peekRecipe(id) : null;
    if (saved) return saved;
    throw error;
  }
}

// Loads the lists in the background, so the tabs open with data already in place
export function warmCache() {
  getMine({}).catch(() => {});
  getFeed({}).catch(() => {});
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
    const saved = fromApi(await apiFetch(existing ? `/recipes/${recipe.id}` : "/recipes", { method: existing ? "PUT" : "POST", body }));
    cache.upsertMine(saved);
    return saved;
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
  cache.forget(id);
}

export async function restoreRecipe(recipe) {
  const timer = pendingDeletes.get(recipe.id);
  if (timer) {
    clearTimeout(timer);
    pendingDeletes.delete(recipe.id);
    cache.upsertMine(recipe);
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
  const copy = fromApi(await apiFetch(`/recipes/${id}/save`, { method: "POST" }));
  cache.upsertMine(copy);
  return copy;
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

// Shared links open without an account, so these two never need a session
export async function getShared(token) {
  return fromApi(await apiFetch(`/share/${encodeURIComponent(token)}`));
}

export async function copySharedToMine(token) {
  const copy = fromApi(await apiFetch(`/share/${encodeURIComponent(token)}/save`, { method: "POST" }));
  cache.upsertMine(copy);
  return copy;
}

function markShared(id, shared) {
  const found = peekRecipe(id);
  if (found) cache.upsertMine({ ...found.recipe, shared });
}

// The same link comes back every time until it is stopped
export async function createShareLink(id) {
  const { url } = await apiFetch(`/recipes/${id}/share`, { method: "POST" });
  markShared(id, true);
  return url;
}

export async function stopSharing(id) {
  await apiFetch(`/recipes/${id}/share`, { method: "DELETE" });
  markShared(id, false);
}
