import { h } from "./ui.js";

const scrollByPath = new Map();
let currentPath = null;
let cleanup = null;
let depth = 0;
let renderCurrent = null;
let leaveGuard = null;
let skipChange = false;

const MORPH_CLASS = "morph-photo";
const MISS_CLASS = "morph-miss";
const LIST_PATH = /^\/(feed)?$/;
const DETAIL_PATH = /^\/recipe\/([^/]+)$/;

// The list photo that the recipe header flies back to
let returnTarget = null;

// Names the photo that morphs into the recipe header, only for the transition that needs it.
// A name with no partner on the other page leaves a ghost of the old photo over the new page.
export function morphPhoto(photo) {
  photo?.style.setProperty("view-transition-name", "recipe-photo");
  document.documentElement.classList.add(MORPH_CLASS);
}

// The first page is drawn without a transition, there is nothing to animate from.
function swap(render, animate) {
  const done = () => {
    returnTarget?.style.removeProperty("view-transition-name");
    returnTarget = null;
    document.documentElement.classList.remove(MORPH_CLASS, MISS_CLASS);
  };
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

// Coming back from a recipe, its header photo shrinks into the card it came from.
// The header is named by the same CSS rule as on the way in, so only the card needs a name.
function prepareReturn(path) {
  const leaving = currentPath?.match(DETAIL_PATH);
  if (!leaving || !LIST_PATH.test(path)) return null;
  const header = document.querySelector("img.hero-photo");
  if (!header || header.getBoundingClientRect().bottom <= 0) return null;
  document.documentElement.classList.add(MORPH_CLASS);
  return decodeURIComponent(leaving[1]);
}

// Names the card photo once the list is drawn, or lets the header fade out when the card is not on screen
function nameReturnTarget(outlet, id) {
  const photo = outlet.querySelector(`a[data-recipe-id="${CSS.escape(id)}"] img`);
  const rect = photo?.getBoundingClientRect();
  if (!rect || rect.bottom <= 0 || rect.top >= window.innerHeight) {
    document.documentElement.classList.add(MISS_CLASS);
    return;
  }
  photo.classList.add("is-loaded");
  photo.style.setProperty("view-transition-name", "recipe-photo");
  returnTarget = photo;
}

// Goes back only when the previous page is inside the app.
export function goBack(fallback = "/") {
  if (depth > 0) history.back();
  else navigate(fallback, { replace: true });
}

// A page can hold the user back: the guard gets a function that leaves anyway and returns false to stay
export function setLeaveGuard(guard) {
  leaveGuard = guard;
}

// Undoes a navigation the guard refused, without drawing anything
function restore(undo) {
  skipChange = true;
  // If the address did not change there is no event to wait for
  setTimeout(() => (skipChange = false), 400);
  undo();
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
    const returningId = prepareReturn(path);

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
      if (returningId) nameReturnTarget(outlet, returningId);
    }, currentPath !== null);

    currentPath = path;
    onChange(path);
  }

  renderCurrent = render;
  window.addEventListener("hashchange", () => {
    if (skipChange) {
      skipChange = false;
      return;
    }
    const popped = typeof history.state?.depth === "number";
    if (leaveGuard) {
      const target = location.hash;
      const steps = popped ? history.state.depth - depth : 0;
      const proceed = () => {
        leaveGuard = null;
        if (popped) history.go(steps);
        else location.hash = target;
      };
      if (leaveGuard(proceed) === false) {
        restore(() => (popped ? history.go(-steps) : history.back()));
        return;
      }
    }
    if (popped) depth = history.state.depth;
    else {
      depth += 1;
      history.replaceState({ depth }, "");
    }
    render();
  });
  history.replaceState({ depth }, "");
  render();
}
