import { getToken, isLoggedIn, SESSION_EVENT } from "./session.js";

// Copy of what the server returned, so screens open at once and the recipe book still works offline.
const KEY = "recetas:cache";
const VIEWED_MAX = 30;
const FILTERED_MAX = 20;
const SAVE_DELAY = 250;

export const feedKey = (q = "", tag = "") => `${q.trim()}\n${tag}`;
export const BASE_FEED = feedKey();

let state = null;
// Filtered feed pages only live in memory, the unfiltered first page is the one that is saved
const filtered = new Map();
let timer = null;

// The account is read from the token, so one account never sees the copy of another
function ownerId() {
  try {
    const payload = getToken().split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(payload)).sub ?? null;
  } catch {
    return null;
  }
}

const blank = () => ({ owner: ownerId(), mine: null, feed: null, viewed: [] });

function load() {
  const owner = ownerId();
  if (state && state.owner === owner) return state;
  filtered.clear();
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    const mine = Boolean(owner) && saved?.owner === owner;
    // A copy that belongs to someone else is removed, not just ignored
    if (saved && !mine) localStorage.removeItem(KEY);
    state = mine ? { ...blank(), ...saved } : blank();
  } catch {
    state = blank();
  }
  return state;
}

function write() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    return true;
  } catch {
    return false;
  }
}

// Writes are grouped, so a burst of changes stores the data once
function persist() {
  clearTimeout(timer);
  timer = setTimeout(flush, SAVE_DELAY);
  timer.unref?.();
}

export function flush() {
  clearTimeout(timer);
  if (!state || !state.owner || write()) return;
  // Out of space: the extras go first, the recipe book is the last thing to drop
  state.viewed = [];
  if (write()) return;
  state.feed = null;
  if (write()) return;
  state.mine = null;
  write();
}

export function readMine() {
  return load().mine;
}

export function writeMine(recipes) {
  load().mine = { at: Date.now(), recipes };
  persist();
}

export function readFeed(key) {
  const s = load();
  return key === BASE_FEED ? s.feed : (filtered.get(key) ?? null);
}

export function writeFeed(key, entry) {
  if (key === BASE_FEED) {
    load().feed = entry;
    persist();
    return;
  }
  load();
  filtered.delete(key);
  filtered.set(key, entry);
  if (filtered.size > FILTERED_MAX) filtered.delete(filtered.keys().next().value);
}

function lists() {
  const s = load();
  return [s.mine?.recipes, s.feed?.recipes, s.viewed, ...[...filtered.values()].map((entry) => entry.recipes)].filter(Boolean);
}

export function findRecipe(id) {
  for (const list of lists()) {
    const found = list.find((recipe) => recipe.id === id);
    if (found) return found;
  }
  return null;
}

// Keeps every copy of a recipe in step, so a list and its detail never disagree
function replaceEverywhere(recipe) {
  lists().forEach((list) => {
    const index = list.findIndex((item) => item.id === recipe.id);
    if (index !== -1) list[index] = recipe;
  });
}

export function rememberRecipe(recipe) {
  const s = load();
  replaceEverywhere(recipe);
  s.viewed = [recipe, ...s.viewed.filter((item) => item.id !== recipe.id)].slice(0, VIEWED_MAX);
  persist();
}

export function upsertMine(recipe) {
  const s = load();
  replaceEverywhere(recipe);
  if (s.mine && !s.mine.recipes.some((item) => item.id === recipe.id)) s.mine.recipes.unshift(recipe);
  persist();
}

export function forget(id) {
  lists().forEach((list) => {
    for (let index = list.length - 1; index >= 0; index--) if (list[index].id === id) list.splice(index, 1);
  });
  persist();
}

export function clearCache() {
  clearTimeout(timer);
  state = blank();
  filtered.clear();
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

if (typeof window !== "undefined") {
  // Signing out removes the copy, private recipes never stay on a shared device
  window.addEventListener(SESSION_EVENT, () => {
    if (!isLoggedIn()) clearCache();
  });
  window.addEventListener("pagehide", flush);
}
