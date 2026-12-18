import { h } from "./ui.js";

const scrollByPath = new Map();
let currentPath = null;
let cleanup = null;
let depth = 0;
let renderCurrent = null;

const MORPH_CLASS = "morph-photo";

// Names the photo that morphs into the recipe header, only for the transition that needs it.
// A name with no partner on the other page leaves a ghost of the old photo over the new page.
export function morphPhoto(photo) {
  photo?.style.setProperty("view-transition-name", "recipe-photo");
  document.documentElement.classList.add(MORPH_CLASS);
}

// The first page is drawn without a transition, there is nothing to animate from.
function swap(render, animate) {
  const done = () => document.documentElement.classList.remove(MORPH_CLASS);
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!animate || reduced || !document.startViewTransition) return Promise.resolve(render()).finally(done);
  const transition = document.startViewTransition(render);
  transition.ready.catch(() => {});
  transition.finished.catch(() => {}).then(done);
  return transition.updateCallbackDone;
}

export function navigate(path, { replace = false } = {}) {
  if (replace) location.replace(`#${path}`);
  else location.hash = path;
}

// Goes back only when the previous page is inside the app.
export function goBack(fallback = "/") {
  if (depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

// Draws the current page again, for when data changed under it.
export function refresh() {
  return renderCurrent?.();
}

export function startRouter(routes, outlet, onChange) {
  async function render() {
    if (currentPath !== null) scrollByPath.set(currentPath, window.scrollY);
    const path = location.hash.slice(1) || "/";

    const match = routes.map(([pattern, view]) => [path.match(pattern), view]).find(([found]) => found);
    const [found, view] = match ?? [null, routes[0][1]];
    const params = found ? found.slice(1).map(decodeURIComponent) : [];

    await swap(async () => {
      cleanup?.();
      cleanup = null;
      outlet.replaceChildren();
      try {
        cleanup = (await view(outlet, ...params)) ?? null;
      } catch (error) {
        // A screen that fails must not leave a blank page
        console.error(error);
        outlet.replaceChildren(h("div", { class: "view" }, h("p", { class: "empty" }, "No se pudo abrir esta pantalla."), h("a", { class: "btn btn-accent", href: "#/" }, "Ir a mi recetario")));
      }
      window.scrollTo(0, scrollByPath.get(path) ?? 0);
    }, currentPath !== null);

    currentPath = path;
    onChange(path);
  }

  renderCurrent = render;
  window.addEventListener("hashchange", () => {
    if (typeof history.state?.depth === "number") depth = history.state.depth;
    else {
      depth += 1;
      history.replaceState({ depth }, "");
    }
    render();
  });
  history.replaceState({ depth }, "");
  render();
}
