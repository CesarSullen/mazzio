import { SUPABASE_URL, SUPABASE_ANON_KEY } from "./config.js";
import { setSession, clearSession } from "./session.js";

const AUTH_ERRORS = {
  invalid_credentials: "Email o contraseña incorrectos",
  email_not_confirmed: "Confirma tu email antes de iniciar sesión",
  user_already_exists: "Ya existe una cuenta con ese email",
  email_exists: "Ya existe una cuenta con ese email",
  weak_password: "La contraseña es demasiado débil",
  same_password: "La nueva contraseña debe ser distinta a la actual",
  over_email_send_rate_limit: "Se enviaron demasiados correos. Intenta de nuevo en un rato",
  over_request_rate_limit: "Demasiados intentos. Espera un momento",
  email_address_invalid: "El email no es válido",
  validation_failed: "Revisa los datos ingresados",
  signup_disabled: "El registro de cuentas está desactivado",
  provider_disabled: "Ese método de inicio de sesión no está activado",
  otp_expired: "El enlace caducó o ya se usó. Pide uno nuevo",
  access_denied: "Se canceló el inicio de sesión",
  bad_jwt: "Tu sesión caducó. Pide un enlace nuevo",
  session_not_found: "Tu sesión caducó. Pide un enlace nuevo",
  no_authorization: "Tu sesión caducó. Pide un enlace nuevo",
};

const GENERIC_ERROR = "No se pudo completar la acción";

async function authFetch(path, body, { method = "POST", token } = {}) {
  let response;
  try {
    response = await fetch(`${SUPABASE_URL}/auth/v1${path}`, {
      method,
      headers: { "Content-Type": "application/json", apikey: SUPABASE_ANON_KEY, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw new Error("No hay conexión con el servidor");
  }

  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(AUTH_ERRORS[data?.error_code ?? data?.error] ?? GENERIC_ERROR);
  return data;
}

const redirectTo = () => encodeURIComponent(location.origin + location.pathname);

// Returns { needsConfirmation: true } when the project asks to confirm the email first
export async function signUp(email, password) {
  const data = await authFetch(`/signup?redirect_to=${redirectTo()}`, { email, password });
  if (!data.access_token) return { needsConfirmation: true };
  setSession(data);
  return { needsConfirmation: false };
}

export async function signIn(email, password) {
  setSession(await authFetch("/token?grant_type=password", { email, password }));
}

export function signOut() {
  clearSession();
}

export async function requestPasswordReset(email) {
  await authFetch(`/recover?redirect_to=${redirectTo()}`, { email });
}

export async function updatePassword(accessToken, password) {
  await authFetch("/user", { password }, { method: "PUT", token: accessToken });
}

export function oauthUrl(provider) {
  return `${SUPABASE_URL}/auth/v1/authorize?provider=${provider}&redirect_to=${redirectTo()}`;
}

// Supabase sends people back with the session or an error in the URL hash, which is wiped right away
export function readAuthRedirect() {
  const params = new URLSearchParams(location.hash.slice(1));
  const hasSession = params.has("access_token");
  const errorCode = params.get("error_code") ?? params.get("error");
  if (!hasSession && !errorCode) return null;

  history.replaceState(null, "", location.pathname + location.search);
  if (!hasSession) return { type: "error", message: AUTH_ERRORS[errorCode] ?? GENERIC_ERROR };

  return {
    type: params.get("type") === "recovery" ? "recovery" : "session",
    session: {
      access_token: params.get("access_token"),
      refresh_token: params.get("refresh_token"),
      expires_in: Number(params.get("expires_in")),
      expires_at: Number(params.get("expires_at")) || undefined,
    },
  };
}
