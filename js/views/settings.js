import { h, icon, toast, openSheet } from "../ui.js";
import { navigate } from "../router.js";
import { isLoggedIn, getEmail } from "../session.js";
import { signOut } from "../auth.js";
import { localCount, runUpload } from "../account.js";
import { getSettings, setSettings } from "../settings.js";
import { VERSION, APP_NAME } from "../config.js";

const UNIT_OPTIONS = [
  ["original", "Originales"],
  ["metric", "Métrico"],
  ["us", "Estándar (US)"],
];

const ABOUT_LINKS = [
  { label: "Desarrollado por Saru", url: "https://cesarsullen.github.io/links" },
  { label: "Apoyar el proyecto", url: "https://cesarsullen.github.io/views/donations" },
  { label: "Informar de un problema", url: `https://wa.me/5351643954?text=${encodeURIComponent(`Hola. Me gustaría informar de un problema en ${APP_NAME}.`)}` },
];

function confirmSignOut() {
  let close;
  const cancel = h("button", { class: "btn btn-ghost", type: "button", onClick: () => close() }, "Cancelar");
  const confirm = h("button", { class: "btn btn-danger", type: "button", onClick: () => {
    close();
    signOut();
    toast("Sesión cerrada");
    navigate("/");
  } }, "Cerrar sesión");

  close = openSheet({
    title: "¿Cerrar sesión?",
    content: h(
      "div",
      { class: "sheet-body" },
      h("p", { class: "sheet-text" }, "Tus recetas siguen en tu cuenta, pero se quitan de este dispositivo y para volver a verlas hará falta conexión."),
      h("div", { class: "sheet-actions" }, cancel, confirm),
    ),
  });
}

export async function settingsView(outlet) {
  // The selector is built once, so the highlight can slide instead of jumping
  const thumb = h("span", { class: "segment-thumb", "aria-hidden": "true" });
  const buttons = UNIT_OPTIONS.map(([value, label]) =>
    h("button", { class: "segment", type: "button", role: "radio", onClick: () => {
      setSettings({ units: value });
      paintSegments();
    } }, label),
  );
  const segments = h("div", { class: "segmented", role: "radiogroup", "aria-label": "Unidades", style: { "--count": UNIT_OPTIONS.length } }, thumb, ...buttons);

  function paintSegments() {
    const index = Math.max(0, UNIT_OPTIONS.findIndex(([value]) => value === getSettings().units));
    segments.style.setProperty("--index", index);
    buttons.forEach((button, i) => {
      button.classList.toggle("segment-on", i === index);
      button.setAttribute("aria-checked", String(i === index));
    });
  }
  paintSegments();

  const account = h("section", { class: "settings-group" });
  function drawAccount() {
    if (!isLoggedIn()) {
      account.replaceChildren(
        h("h2", { class: "settings-label" }, "Cuenta"),
        h("p", { class: "settings-hint settings-hint-flush" }, "Sin cuenta tus recetas se quedan en este dispositivo. Con una cuenta ves el feed, guardas recetas de otros y las tienes en todos tus dispositivos."),
        h("button", { class: "btn btn-accent btn-block", type: "button", onClick: () => navigate("/login") }, "Iniciar sesión o crear cuenta"),
      );
      return;
    }
    const pending = localCount();
    account.replaceChildren(...[
      h("h2", { class: "settings-label" }, "Cuenta"),
      h("div", { class: "settings-row" }, h("span", { class: "settings-name" }, "Sesión"), h("span", { class: "settings-value settings-email" }, getEmail() ?? "Iniciada")),
      pending
        ? h("button", { class: "btn btn-outline btn-block", type: "button", onClick: async (event) => {
            await runUpload(event.currentTarget);
            drawAccount();
          } }, icon("cloud-arrow-up"), h("span", {}, pending === 1 ? "Subir 1 receta de este dispositivo" : `Subir ${pending} recetas de este dispositivo`))
        : null,
      h("button", { class: "btn btn-danger btn-block", type: "button", onClick: confirmSignOut }, "Cerrar sesión"),
    ].filter(Boolean));
  }
  drawAccount();

  const about = h(
    "div",
    { class: "settings-list" },
    ABOUT_LINKS.map(({ label, url }) =>
      h("a", { class: "settings-row settings-link", href: url, target: "_blank", rel: "noopener noreferrer" }, h("span", { class: "settings-name" }, label), icon("arrow-up-right")),
    ),
  );

  outlet.append(
    h(
      "div",
      { class: "view view-settings" },
      h("header", { class: "page-header" }, h("h1", { class: "page-title" }, "Ajustes")),
      account,
      h(
        "section",
        { class: "settings-group" },
        h("h2", { class: "settings-label" }, "Unidades al abrir una receta"),
        segments,
        h("p", { class: "settings-hint" }, "Dentro de cada receta puedes cambiarlas sin afectar a este ajuste."),
      ),
      h("section", { class: "settings-group" }, h("h2", { class: "settings-label" }, "Acerca de"), about),
      h("section", { class: "settings-group" }, h("div", { class: "settings-row" }, h("span", { class: "settings-name" }, "Versión"), h("span", { class: "settings-value" }, VERSION))),
    ),
  );
}
