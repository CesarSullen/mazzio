import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";

// A small stand-in for localStorage, with an optional size limit to mimic a full device
const store = new Map();
let limit = Infinity;
globalThis.localStorage = {
  getItem: (key) => store.get(key) ?? null,
  setItem: (key, value) => {
    if (String(value).length > limit) throw new Error("QuotaExceededError");
    store.set(key, String(value));
  },
  removeItem: (key) => store.delete(key),
};

const token = (sub) => `x.${Buffer.from(JSON.stringify({ sub })).toString("base64url")}.y`;
const signInAs = (sub) => store.set("recetas:token", token(sub));

const cache = await import("../js/cache.js");

const recipe = (id, extra = {}) => ({ id, title: `Receta ${id}`, updatedAt: 1, owned: true, ...extra });

beforeEach(() => {
  store.clear();
  limit = Infinity;
  signInAs("user-a");
  cache.clearCache();
});

test("the recipe book is kept and read back", () => {
  cache.writeMine([recipe("a"), recipe("b")]);
  const entry = cache.readMine();
  assert.deepEqual(entry.recipes.map((r) => r.id), ["a", "b"]);
  assert.ok(entry.at > 0);
});

test("saving a recipe replaces every copy and adds new ones to the recipe book", () => {
  cache.writeMine([recipe("a")]);
  cache.writeFeed(cache.BASE_FEED, { at: 1, recipes: [recipe("a")], next: null, tags: [] });
  cache.upsertMine(recipe("a", { title: "Nuevo", updatedAt: 2 }));
  cache.upsertMine(recipe("c"));
  assert.equal(cache.readMine().recipes.find((r) => r.id === "a").title, "Nuevo");
  assert.equal(cache.readFeed(cache.BASE_FEED).recipes[0].title, "Nuevo");
  assert.deepEqual(cache.readMine().recipes.map((r) => r.id), ["c", "a"]);
});

test("a deleted recipe disappears from every list", () => {
  cache.writeMine([recipe("a"), recipe("b")]);
  cache.writeFeed(cache.BASE_FEED, { at: 1, recipes: [recipe("a")], next: null, tags: [] });
  cache.rememberRecipe(recipe("a"));
  cache.forget("a");
  assert.equal(cache.findRecipe("a"), null);
  assert.deepEqual(cache.readMine().recipes.map((r) => r.id), ["b"]);
});

test("a recipe is found in the lists and among the ones opened", () => {
  cache.writeMine([recipe("a")]);
  cache.rememberRecipe(recipe("z"));
  assert.equal(cache.findRecipe("a").id, "a");
  assert.equal(cache.findRecipe("z").id, "z");
  assert.equal(cache.findRecipe("nope"), null);
});

test("only the latest opened recipes are kept", () => {
  for (let i = 0; i < 40; i++) cache.rememberRecipe(recipe(`r${i}`));
  assert.equal(cache.findRecipe("r39").id, "r39");
  assert.equal(cache.findRecipe("r5"), null);
});

test("the first page of the feed is saved and filtered pages stay in memory", () => {
  cache.writeFeed(cache.BASE_FEED, { at: 1, recipes: [recipe("a")], next: "n", tags: ["cena"] });
  cache.writeFeed(cache.feedKey("", "cena"), { at: 1, recipes: [recipe("b")], next: null, tags: [] });
  cache.flush();
  const saved = JSON.parse(store.get("recetas:cache"));
  assert.equal(saved.feed.recipes[0].id, "a");
  assert.equal(JSON.stringify(saved).includes('"b"'), false);
  assert.equal(cache.readFeed(cache.feedKey("", "cena")).recipes[0].id, "b");
});

test("another account never sees the copy of the previous one", () => {
  cache.writeMine([recipe("a")]);
  cache.flush();
  signInAs("user-b");
  assert.equal(cache.readMine(), null);
  signInAs("user-a");
  assert.equal(cache.readMine(), null);
});

test("the saved copy survives a reload of the app", async () => {
  cache.writeMine([recipe("a")]);
  cache.flush();
  // A new instance of the module starts empty, like the app does after a reload
  const reloaded = await import(`../js/cache.js?reload=${Date.now()}`);
  assert.equal(reloaded.readMine().recipes[0].id, "a");
});

test("clearing removes the copy from the device", () => {
  cache.writeMine([recipe("a")]);
  cache.flush();
  cache.clearCache();
  assert.equal(store.has("recetas:cache"), false);
  assert.equal(cache.readMine(), null);
});

test("when the device is full the extras go first and the recipe book stays", () => {
  cache.writeMine([recipe("a")]);
  for (let i = 0; i < 20; i++) cache.rememberRecipe(recipe(`r${i}`, { notes: "x".repeat(200) }));
  limit = 600;
  cache.flush();
  const saved = JSON.parse(store.get("recetas:cache"));
  assert.deepEqual(saved.viewed, []);
  assert.equal(saved.mine.recipes[0].id, "a");
});
