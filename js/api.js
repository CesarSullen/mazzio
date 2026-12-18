import * as local from "./local.js";
import * as cloud from "./cloud.js";
import { isLoggedIn } from "./session.js";

// Signed in: everything goes to the server. Signed out: only this device.
const source = () => (isLoggedIn() ? cloud : local);

export const getFeed = (filters) => cloud.getFeed(filters);
export const getMine = (filters) => source().getMine(filters);
export const getRecipe = (id) => source().getRecipe(id);

// Answers at once from what is already here, or null when there is nothing yet
export const peekFeed = (filters) => cloud.peekFeed(filters);
export const peekMine = (filters) => source().peekMine(filters);
export const peekRecipe = (id) => source().peekRecipe(id);

export function warmCache() {
  if (isLoggedIn() && navigator.onLine) cloud.warmCache();
}
export const saveRecipe = (recipe) => source().saveRecipe(recipe);
export const removeRecipe = (id) => source().removeRecipe(id);
export const restoreRecipe = (recipe) => source().restoreRecipe(recipe);

export const copyToMine = (id) => cloud.copyToMine(id);
export const getShared = (token) => cloud.getShared(token);
export const copySharedToMine = (token) => cloud.copySharedToMine(token);
export const createShareLink = (id) => cloud.createShareLink(id);
export const stopSharing = (id) => cloud.stopSharing(id);
export const reportRecipe = (id, reason) => cloud.reportRecipe(id, reason);
export const importFromUrl = (url) => cloud.importFromUrl(url);
export const fetchRemoteImage = (url) => cloud.fetchRemoteImage(url);
export const flushPendingDeletes = () => cloud.flushPendingDeletes();
