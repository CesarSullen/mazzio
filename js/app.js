import { h, icon } from "./ui.js";
import { startRouter, navigate } from "./router.js";
import { listView, openAddSheet } from "./views/list.js";
import { detailView, sharedView } from "./views/detail.js";
import { editorView } from "./views/editor.js";
import { settingsView } from "./views/settings.js";
import { authView, startRecovery } from "./views/auth.js";
import { readAuthRedirect } from "./auth.js";
import { setSession, EXPIRED_EVENT, SESSION_EVENT } from "./session.js";
import { flushPendingDeletes, warmCache } from "./api.js";
import { toast } from "./ui.js";
import { watchServiceWorker } from "./sw-update.js";
import { APP_NAME } from "./config.js";

const TABS = [
  { href: "#/", path: "/", icon: "book-open-text", label: "Mi recetario" },
  { href: "#/feed", path: "/feed", icon: "squares-four", label: "Feed" },
  { href: "#/settings", path: "/settings", icon: "gear", label: "Ajustes" },
];

const routes = [
  [/^\/$/, listView("mine")],
  [/^\/feed$/, listView("feed")],
  [/^\/recipe\/([^/]+)$/, detailView],
  [/^\/s\/([^/]+)$/, sharedView],
  [/^\/new$/, editorView],
  [/^\/edit\/([^/]+)$/, editorView],
  [/^\/settings$/, settingsView],
  [/^\/login$/, authView],
];

const links = TABS.map((tab) =>
  h("a", { class: "nav-item", href: tab.href }, icon(tab.icon), h("span", { class: "nav-label" }, tab.label)),
);

const nav = h(
  "nav",
  { class: "nav", "aria-label": "Principal" },
  h("div", { class: "nav-brand" }, APP_NAME),
  ...links,
  h("button", { class: "btn btn-accent nav-new", type: "button", onClick: openAddSheet }, icon("plus"), h("span", {}, "Nueva receta")),
);
const outlet = h("main", { class: "main" });

const app = h("div", { class: "app" }, nav, outlet);
document.body.append(app, h("div", { class: "toasts", "aria-live": "polite" }));

window.addEventListener(EXPIRED_EVENT, () => {
  toast("Tu sesión caducó, vuelve a entrar");
  navigate("/login");
});
window.addEventListener("pagehide", flushPendingDeletes);

// Nothing in the app is dragged out of place, links and icons included
document.addEventListener("dragstart", (event) => event.preventDefault());

// Lists load in the background after signing in and when the connection comes back
window.addEventListener(SESSION_EVENT, warmCache);
window.addEventListener("online", warmCache);

// A confirmation, Google or recovery link brings the session back in the URL hash
const redirect = readAuthRedirect();
if (redirect?.type === "session") setSession(redirect.session);
if (redirect?.type === "recovery") startRecovery(redirect.session);
if (redirect?.type === "error") setTimeout(() => toast(redirect.message, { duration: 5000 }), 300);

startRouter(routes, outlet, (path) => {
  const index = TABS.findIndex((tab) => tab.path === path);
  if (index !== -1) links.forEach((link, i) => (i === index ? link.setAttribute("aria-current", "page") : link.removeAttribute("aria-current")));
  app.classList.toggle("app-reading", /^\/(recipe|edit|new|login|s\/)/.test(path));
});

warmCache();

watchServiceWorker({
  onUpdate: (apply) => toast("Hay una versión nueva", { duration: 10000, action: { label: "Actualizar", onClick: apply } }),
  // Never reload while a recipe is being written
  isBusy: () => /^#\/(new|edit)/.test(location.hash),
});
