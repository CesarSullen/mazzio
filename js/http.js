import { API_BASE_URL } from "./config.js";
import { getToken, isExpiring, refreshSession, expireSession } from "./session.js";

const NETWORK_ERROR = "No hay conexión con el servidor";

async function send(path, options, isRetry = false) {
  if (isExpiring()) await refreshSession();
  const token = getToken();

  let response;
  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      ...options,
      headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...options.headers },
    });
  } catch {
    throw new Error(NETWORK_ERROR);
  }

  if (response.status === 401 && token) {
    if (!isRetry && (await refreshSession())) return send(path, options, true);
    expireSession();
  }
  return response;
}

async function fail(response) {
  const data = await response.json().catch(() => null);
  const error = new Error(data?.error ?? "Algo salió mal");
  error.status = response.status;
  return error;
}

export async function apiFetch(path, { method = "GET", body } = {}) {
  const response = await send(path, {
    method,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) throw await fail(response);
  return response.json().catch(() => null);
}

export async function apiUpload(path, formData) {
  const response = await send(path, { method: "POST", body: formData });
  if (!response.ok) throw await fail(response);
  return response.json();
}

export async function apiBlob(path, body) {
  const response = await send(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw await fail(response);
  return response.blob();
}

// Delete that survives the page closing, used when an undo window is cut short
export function apiBeaconDelete(path) {
  const token = getToken();
  if (!token) return;
  fetch(`${API_BASE_URL}${path}`, { method: "DELETE", headers: { Authorization: `Bearer ${token}` }, keepalive: true }).catch(() => {});
}
