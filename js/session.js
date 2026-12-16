import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";

const TOKEN_KEY = "recetas:token";
const REFRESH_KEY = "recetas:refresh";
const EXPIRES_KEY = "recetas:expires";
const EMAIL_KEY = "recetas:email";
const REFRESH_MARGIN_SECONDS = 60;

export const SESSION_EVENT = "recetas:session";
export const EXPIRED_EVENT = "recetas:expired";

function read(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

export function getToken() {
  return read(TOKEN_KEY);
}

export function isLoggedIn() {
  return Boolean(getToken());
}

export function getEmail() {
  return read(EMAIL_KEY);
}

export function setSession({ access_token, refresh_token, expires_at, expires_in, user }) {
  write(TOKEN_KEY, access_token);
  if (refresh_token) write(REFRESH_KEY, refresh_token);
  write(EXPIRES_KEY, String(expires_at ?? Math.floor(Date.now() / 1000) + expires_in));
  if (user?.email) write(EMAIL_KEY, user.email);
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function clearSession() {
  [TOKEN_KEY, REFRESH_KEY, EXPIRES_KEY, EMAIL_KEY].forEach((key) => {
    try {
      localStorage.removeItem(key);
    } catch {}
  });
  window.dispatchEvent(new Event(SESSION_EVENT));
}

export function expireSession() {
  if (!isLoggedIn()) return;
  clearSession();
  window.dispatchEvent(new Event(EXPIRED_EVENT));
}

export function isExpiring() {
  const expiresAt = Number(read(EXPIRES_KEY));
  return expiresAt > 0 && Date.now() / 1000 >= expiresAt - REFRESH_MARGIN_SECONDS;
}

let refreshing = null;

// Returns true when a new token was obtained
export function refreshSession() {
  const refreshToken = read(REFRESH_KEY);
  if (!refreshToken) return Promise.resolve(false);

  refreshing ??= fetch(`${SUPABASE_URL}/auth/v1/token?grant_type=refresh_token`, {
    method: "POST",
    headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY },
    body: JSON.stringify({ refresh_token: refreshToken }),
  })
    .then(async (response) => {
      if (response.ok) {
        setSession(await response.json());
        return true;
      }
      if (response.status >= 400 && response.status < 500) expireSession();
      return false;
    })
    .catch(() => false)
    .finally(() => {
      refreshing = null;
    });

  return refreshing;
}
