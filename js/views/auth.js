import { h, icon, toast } from "../ui.js";
import { signIn, signUp, requestPasswordReset, updatePassword, oauthUrl } from "../auth.js";
import { OAUTH_PROVIDERS, APP_NAME } from "../config.js";
import { navigate } from "../router.js";
import { offerLocalUpload } from "../account.js";
import { setSession } from "../session.js";

const MIN_PASSWORD = 6;

// Set by app.js when the person comes back from a password recovery link
let recoverySession = null;
export function startRecovery(session) {
  recoverySession = session;
  navigate("/login", { replace: true });
}

const TITLES = {
  login: ["Inicia sesión", "Entra para ver el feed y guardar tus recetas en la nube."],
  register: ["Crea tu cuenta", "Con una cuenta puedes ver el feed y tener tus recetas en cualquier dispositivo."],
  forgot: ["Recuperar contraseña", "Te enviamos un enlace al correo para elegir una nueva."],
  recovery: ["Nueva contraseña", "Elige la contraseña con la que vas a entrar."],
};

function passwordField(label, autocomplete) {
  const input = h("input", { class: "input", type: "password", placeholder: label, autocomplete, "aria-label": label, required: true });
  const toggle = h("button", { class: "field-toggle", type: "button", "aria-label": "Mostrar contraseña" }, icon("eye"));
  toggle.addEventListener("click", () => {
    const show = input.type === "password";
    input.type = show ? "text" : "password";
    toggle.replaceChildren(icon(show ? "eye-slash" : "eye"));
    toggle.setAttribute("aria-label", show ? "Ocultar contraseña" : "Mostrar contraseña");
  });
  return { input, node: h("div", { class: "field-wrap" }, input, toggle) };
}

export async function authView(outlet) {
  let mode = recoverySession ? "recovery" : "login";
  const root = h("div", { class: "view view-auth" });
  outlet.append(root);

  function draw() {
    const [title, subtitle] = TITLES[mode];
    const email = h("input", { class: "input", type: "email", placeholder: "Email", autocomplete: "username", autocapitalize: "none", spellcheck: "false", required: true, "aria-label": "Email" });
    const password = passwordField(mode === "recovery" ? "Nueva contraseña" : "Contraseña", mode === "login" ? "current-password" : "new-password");
    const confirm = passwordField("Repite la contraseña", "new-password");
    const submit = h("button", { class: "btn btn-accent btn-block", type: "submit" }, { login: "Entrar", register: "Registrarme", forgot: "Enviar enlace", recovery: "Guardar contraseña" }[mode]);

    const form = h(
      "form",
      { class: "auth-form", novalidate: true },
      mode === "recovery" ? null : email,
      mode === "forgot" ? null : password.node,
      mode === "register" || mode === "recovery" ? confirm.node : null,
      mode === "login" ? h("button", { class: "link-btn auth-forgot", type: "button", onClick: () => switchTo("forgot") }, "¿Olvidaste tu contraseña?") : null,
      submit,
    );

    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const address = email.value.trim().toLowerCase();
      if (mode !== "recovery" && !address.includes("@")) return fail(email, "Escribe un email válido");
      if (mode !== "forgot" && password.input.value.length < MIN_PASSWORD) return fail(password.input, `La contraseña necesita al menos ${MIN_PASSWORD} caracteres`);
      if ((mode === "register" || mode === "recovery") && password.input.value !== confirm.input.value) return fail(confirm.input, "Las contraseñas no coinciden");

      submit.disabled = true;
      submit.classList.add("is-loading");
      try {
        await run(address, password.input.value);
      } catch (error) {
        toast(error.message);
        submit.disabled = false;
        submit.classList.remove("is-loading");
      }
    });

    const oauth = mode === "login" || mode === "register" ? OAUTH_PROVIDERS.map((provider) => h("a", { class: "btn btn-outline btn-block", href: oauthUrl(provider) }, icon("google-logo"), h("span", {}, "Continuar con Google"))) : [];

    root.replaceChildren(
      h("button", { class: "btn btn-ghost btn-small auth-skip", type: "button", onClick: () => navigate("/", { replace: true }) }, "Ahora no"),
      h("div", { class: "auth-card" },
        h("h1", { class: "auth-title" }, mode === "login" || mode === "register" ? APP_NAME : title),
        mode === "login" || mode === "register" ? h("h2", { class: "auth-heading" }, title) : null,
        h("p", { class: "auth-subtitle" }, subtitle),
        form,
        oauth.length ? h("div", { class: "auth-divider" }, h("span", {}, "o")) : null,
        ...oauth,
        mode === "login" || mode === "register"
          ? h("button", { class: "link-btn auth-switch", type: "button", onClick: () => switchTo(mode === "login" ? "register" : "login") }, mode === "login" ? "¿No tienes cuenta? Regístrate" : "¿Ya tienes cuenta? Inicia sesión")
          : h("button", { class: "link-btn auth-switch", type: "button", onClick: () => switchTo("login") }, "Volver a iniciar sesión"),
      ),
    );
    if (mode !== "recovery") email.focus({ preventScroll: true });
  }

  function fail(input, message) {
    toast(message);
    input.focus();
    input.classList.add("input-shake");
    input.addEventListener("animationend", () => input.classList.remove("input-shake"), { once: true });
  }

  function switchTo(next) {
    mode = next;
    draw();
  }

  async function run(email, password) {
    if (mode === "login") {
      await signIn(email, password);
      return done();
    }
    if (mode === "register") {
      const { needsConfirmation } = await signUp(email, password);
      if (needsConfirmation) {
        toast("Revisa tu email para confirmar la cuenta", { duration: 5000 });
        return switchTo("login");
      }
      return done();
    }
    if (mode === "forgot") {
      await requestPasswordReset(email);
      toast("Si el email existe, te llegará un enlace", { duration: 5000 });
      return switchTo("login");
    }
    await updatePassword(recoverySession.access_token, password);
    setSession(recoverySession);
    recoverySession = null;
    toast("Contraseña actualizada");
    done();
  }

  function done() {
    navigate("/", { replace: true });
    offerLocalUpload(() => navigate("/"));
  }

  draw();
}
