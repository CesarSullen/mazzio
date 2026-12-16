import { h, icon, toast } from "../ui.js";
import { navigate } from "../router.js";
import { isLoggedIn, getEmail } from "../session.js";
import { signOut } from "../auth.js";
import { localCount, runUpload } from "../account.js";
import { getSettings, setSettings } from "../settings.js";
import { VERSION } from "../config.js";

const UNIT_OPTIONS = [
  ["original", "Originales"],
  ["metric", "Métrico"],
  ["us", "Estándar (US)"],
];

export async function settingsView(outlet) {
  const segments = h("div", { class: "segmented", role: "radiogroup", "aria-label": "Unidades" });

  function drawSegments() {
    segments.replaceChildren(
      ...UNIT_OPTIONS.map(([value, label]) =>
        h("button", { class: `segment${getSettings().units === value ? " segment-on" : ""}`, type: "button", role: "radio", "aria-checked": String(getSettings().units === value), onClick: () => {
          setSettings({ units: value });
          drawSegments();
        } }, label),
      ),
    );
  }
  drawSegments();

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
      h("div", { class: "settings-row" }, h("span", {}, "Sesión"), h("span", { class: "settings-value settings-email" }, getEmail() ?? "Iniciada")),
      pending
        ? h("button", { class: "btn btn-outline btn-block", type: "button", onClick: async (event) => {
            await runUpload(event.currentTarget);
            drawAccount();
          } }, icon("cloud-arrow-up"), h("span", {}, pending === 1 ? "Subir 1 receta de este dispositivo" : `Subir ${pending} recetas de este dispositivo`))
        : null,
      h("button", { class: "btn btn-ghost btn-block", type: "button", onClick: () => {
        signOut();
        toast("Sesión cerrada");
        navigate("/");
      } }, icon("sign-out"), h("span", {}, "Cerrar sesión")),
    ].filter(Boolean));
  }
  drawAccount();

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
      h("section", { class: "settings-group" }, h("div", { class: "settings-row" }, h("span", {}, "Versión"), h("span", { class: "settings-value" }, VERSION))),
    ),
  );
}
