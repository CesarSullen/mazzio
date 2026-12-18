import { h, icon, toast, openSheet, debounce } from "../ui.js";
import { getFeed, getMine, peekFeed, peekMine, copyToMine } from "../api.js";
import { initPullToRefresh } from "../pull-refresh.js";
import { formatDuration } from "../recipe/markdown.js";
import { importMarkdownFiles } from "../import.js";
import { navigate, morphPhoto } from "../router.js";
import { openLinkSheet } from "../import-link.js";
import { isLoggedIn } from "../session.js";

const KINDS = {
  feed: { title: "Feed", load: getFeed, peek: peekFeed, empty: "Todavía no hay recetas publicadas.", emptyFiltered: "No hay recetas con esos filtros." },
  mine: { title: "Mi recetario", load: getMine, peek: peekMine, empty: "Tu recetario está vacío. Escribe una receta o importa archivos Markdown.", emptyFiltered: "No hay recetas con esos filtros." },
};

// The offline notice shows once, and again after the connection comes back
let offlineNoticed = false;
window.addEventListener("online", () => {
  offlineNoticed = false;
});

function noticeOffline() {
  if (offlineNoticed) return;
  offlineNoticed = true;
  toast("Sin conexión. Mostrando lo guardado", { duration: 2500 });
}

// Search text and tag stay when you come back from a recipe.
const filters = { feed: { q: "", tag: "" }, mine: { q: "", tag: "" } };

// Photos fade in once loaded instead of popping in
function fadeImage(img) {
  const show = () => img.classList.add("is-loaded");
  img.addEventListener("load", show, { once: true });
  img.addEventListener("error", show, { once: true });
  return img;
}

// Host name of the source link, shown in the meta line
function sourceHost(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function row(recipe, index) {
  const photo = recipe.thumbUrl || recipe.imageUrl;
  const host = sourceHost(recipe.sourceUrl);
  const meta = [
    recipe.minutes ? [icon("clock"), formatDuration(recipe.minutes)] : null,
    recipe.tags?.[0] ? [icon("tag"), recipe.tags[0]] : null,
    host ? [icon("book-open-text"), host] : null,
  ].filter(Boolean);

  return h(
    "a",
    {
      class: "row",
      href: `#/recipe/${encodeURIComponent(recipe.id)}`,
      "data-recipe-id": recipe.id,
      style: { "--i": Math.min(index, 12) },
      onClick: (event) => morphPhoto(event.currentTarget.querySelector(".row-photo")),
    },
    photo
      ? fadeImage(h("img", { class: "row-photo fade-img", src: photo, alt: "", loading: "lazy", decoding: "async" }))
      : h("div", { class: "row-photo row-photo-empty" }, icon("fork-knife")),
    h(
      "div",
      { class: "row-body" },
      h("h2", { class: "row-title" }, recipe.title),
      meta.length ? h("p", { class: "row-meta" }, ...meta.map((parts) => h("span", { class: "row-meta-item" }, ...parts))) : null,
      recipe.description ? h("p", { class: "row-text" }, recipe.description) : null,
    ),
  );
}

function card(recipe, index, kind) {
  if (kind === "mine") return row(recipe, index);
  const photo = recipe.thumbUrl || recipe.imageUrl;
  const children = [
    photo
      ? fadeImage(h("img", { class: "card-photo fade-img", src: photo, alt: "", loading: "lazy", decoding: "async" }))
      : h("div", { class: "card-photo card-photo-empty" }, icon("fork-knife")),
  ];

  if (kind === "feed" && !recipe.owned) {
    children.push(
      h("button", {
        class: "card-save",
        type: "button",
        "aria-label": "Guardar en mi recetario",
        onClick: async (event) => {
          event.preventDefault();
          event.stopPropagation();
          const button = event.currentTarget;
          try {
            await copyToMine(recipe.id);
            button.classList.add("card-save-done");
            button.replaceChildren(icon("check"));
            toast("Guardada en tu recetario");
          } catch (error) {
            toast(error.message);
          }
        },
      }, icon("bookmark-simple")),
    );
  }

  return h(
    "a",
    {
      class: "card",
      href: `#/recipe/${encodeURIComponent(recipe.id)}`,
      "data-recipe-id": recipe.id,
      style: { "--i": Math.min(index, 12) },
      // Names the photo so it can morph into the recipe header
      onClick: (event) => morphPhoto(event.currentTarget.querySelector(".card-photo")),
    },
    h("div", { class: "card-media" }, children),
    h("h2", { class: "card-title" }, recipe.title),
    recipe.minutes ? h("p", { class: "card-meta" }, icon("clock"), formatDuration(recipe.minutes)) : null,
  );
}

export function openAddSheet() {
  let close;
  const fileInput = h("input", {
    class: "file-input",
    type: "file",
    accept: ".md,.markdown,text/markdown,text/plain",
    multiple: true,
    onChange: async () => {
      const files = [...fileInput.files];
      fileInput.value = "";
      if (!files.length) return;
      close();
      await importMarkdownFiles(files);
    },
  });

  const option = (iconName, label, hint, onClick) =>
    h("button", { class: "sheet-option", type: "button", onClick }, h("span", { class: "sheet-option-icon" }, icon(iconName)), h("span", { class: "sheet-option-text" }, h("strong", {}, label), h("small", {}, hint)));

  close = openSheet({
    title: "Añadir receta",
    content: h(
      "div",
      { class: "sheet-options" },
      option("pencil-simple", "Escribir una receta", "Con ingredientes, pasos y foto", () => {
        close();
        navigate("/new");
      }),
      option("link", "Importar desde un enlace", "Lee la receta de una página web", () => {
        close();
        openLinkSheet();
      }),
      option("file-arrow-up", "Importar archivos Markdown", "Uno o varios archivos .md", () => fileInput.click()),
      fileInput,
    ),
  });
}

function lockedFeed() {
  return h(
    "div",
    { class: "locked" },
    h("span", { class: "locked-icon" }, icon("lock-key")),
    h("h2", { class: "locked-title" }, "El feed es para quien tiene cuenta"),
    h("p", { class: "locked-text" }, "Inicia sesión para ver las recetas que publica la gente."),
    h("button", { class: "btn btn-accent", type: "button", onClick: () => navigate("/login") }, "Iniciar sesión"),
  );
}

const skeletons = (kind) =>
  Array.from({ length: 6 }, (_, index) =>
    kind === "mine"
      ? h("div", { class: "row row-skeleton", style: { "--i": index }, "aria-hidden": "true" }, h("div", { class: "row-photo" }), h("div", { class: "row-body" }, h("div", { class: "skeleton-line" }), h("div", { class: "skeleton-line skeleton-short" })))
      : h("div", { class: "card card-skeleton", style: { "--i": index }, "aria-hidden": "true" }, h("div", { class: "card-media" }), h("div", { class: "skeleton-line" })),
  );

export function listView(kind) {
  const config = KINDS[kind];

  return function render(outlet) {
    const state = filters[kind];
    const locked = kind === "feed" && !isLoggedIn();
    const grid = h("div", { class: kind === "mine" ? "list" : "grid" });
    const chips = h("div", { class: "chips", role: "group", "aria-label": "Etiquetas" });
    const sentinel = h("div", { class: "grid-end" });
    const search = h("input", {
      class: "search-input",
      type: "search",
      placeholder: "Buscar recetas o ingredientes",
      value: state.q,
      "aria-label": "Buscar",
      autocomplete: "off",
      enterkeyhint: "search",
    });

    outlet.append(
      h(
        "div",
        { class: `view view-list${locked ? " view-locked" : ""}` },
        h(
          "header",
          { class: "page-header" },
          h("h1", { class: "page-title" }, config.title),
          h("button", { class: "btn btn-accent btn-round header-add", type: "button", "aria-label": "Añadir receta", onClick: openAddSheet }, icon("plus")),
        ),
        ...(locked ? [lockedFeed()] : [h("label", { class: "search" }, icon("magnifying-glass"), search), chips, grid, sentinel]),
      ),
    );
    if (locked) return;

    let requestId = 0;
    let next = null;
    let loadingMore = false;
    let tags = [];
    // What is on screen, to skip drawing the same thing twice
    let drawn = "";

    const signature = (data) => `${data.recipes.map((recipe) => `${recipe.id}.${recipe.updatedAt}`).join(",")}|${data.tags.join(",")}|${data.next ?? ""}`;

    // Chips are only rebuilt when the tags change, otherwise the selected one just moves
    function paintChips() {
      const key = tags.join("\n");
      if (chips.dataset.tags !== key) {
        chips.dataset.tags = key;
        chips.replaceChildren(
          ...["", ...tags].map((tag) =>
            h("button", { class: "chip", type: "button", "data-tag": tag, onClick: () => {
              state.tag = state.tag === tag ? "" : tag;
              refresh({ animate: true });
            } }, tag || "Todas"),
          ),
        );
      }
      chips.hidden = tags.length === 0;
      chips.querySelectorAll(".chip").forEach((chip) => {
        const on = chip.dataset.tag === state.tag;
        chip.classList.toggle("chip-on", on);
        chip.setAttribute("aria-pressed", String(on));
      });
    }

    function draw(data, { animate }) {
      next = data.next ?? null;
      tags = data.tags;
      paintChips();
      const filtered = state.q || state.tag;
      grid.classList.toggle("is-entering", animate);
      grid.replaceChildren(
        ...(data.recipes.length
          ? data.recipes.map((recipe, index) => card(recipe, index, kind))
          : [h("p", { class: "empty" }, filtered ? config.emptyFiltered : config.empty)]),
      );
      drawn = signature(data);
      watchEnd();
    }

    // Shows what is already saved right away and then checks with the server in the background
    async function refresh({ animate = false, force = false } = {}) {
      const mine = ++requestId;
      const query = { q: state.q, tag: state.tag };
      paintChips();

      const saved = config.peek(query);
      const usable = Boolean(saved) && (saved.recipes.length > 0 || !saved.provisional);
      if (usable) {
        if (signature(saved) !== drawn) draw(saved, { animate });
        grid.classList.remove("is-loading");
      } else if (!drawn) {
        grid.replaceChildren(...skeletons(kind));
      } else {
        grid.classList.add("is-loading");
      }

      let data;
      try {
        data = await config.load(force ? { ...query, force: true } : query);
      } catch (error) {
        if (mine !== requestId) return;
        grid.classList.remove("is-loading");
        if (usable) return noticeOffline();
        drawn = "";
        grid.replaceChildren(h("div", { class: "empty" }, h("p", {}, error.message), h("button", { class: "btn btn-ghost btn-small", type: "button", onClick: refresh }, "Reintentar")));
        return;
      }
      if (mine !== requestId) return;
      grid.classList.remove("is-loading");
      if (data.offline) noticeOffline();
      if (signature(data) !== drawn) draw(data, { animate: !usable });
    }

    async function loadMore() {
      if (!next || loadingMore) return;
      loadingMore = true;
      try {
        const data = await config.load({ q: state.q, tag: state.tag, before: next });
        next = data.next ?? null;
        grid.append(...data.recipes.map((recipe, index) => card(recipe, index, kind)));
        // The saved copy now holds every page, so it matches what is on screen
        const saved = config.peek({ q: state.q, tag: state.tag });
        if (saved) drawn = signature(saved);
      } catch (error) {
        toast(error.message);
      } finally {
        loadingMore = false;
        watchEnd();
      }
    }

    // Observing again after each batch fires the callback if the end is still on screen
    const observer = new IntersectionObserver((entries) => entries.some((entry) => entry.isIntersecting) && loadMore(), { rootMargin: "600px" });
    function watchEnd() {
      observer.unobserve(sentinel);
      observer.observe(sentinel);
    }

    search.addEventListener("input", debounce(() => {
      state.q = search.value;
      refresh();
    }, kind === "mine" ? 60 : 250));

    // Back in the app or back online, the list checks for news without redrawing what did not change
    const revalidate = () => {
      if (document.visibilityState === "visible" && navigator.onLine) refresh();
    };
    window.addEventListener("online", revalidate);
    document.addEventListener("visibilitychange", revalidate);

    // Pulling the page down asks the server again, skipping the recent copy
    const stopPull = initPullToRefresh({
      content: outlet,
      canPull: () => isLoggedIn() && !document.querySelector(".sheet, .menu"),
      onRefresh: () => refresh({ force: true }),
    });

    refresh();
    return () => {
      stopPull();
      requestId++;
      observer.disconnect();
      window.removeEventListener("online", revalidate);
      document.removeEventListener("visibilitychange", revalidate);
    };
  };
}
