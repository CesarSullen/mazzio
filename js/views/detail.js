import { h, icon, toast, openMenu, openSheet, slugify, downloadText } from "../ui.js";
import { getRecipe, peekRecipe, copyToMine, removeRecipe, restoreRecipe, saveRecipe, reportRecipe, getShared, copySharedToMine, createShareLink, stopSharing } from "../api.js";
import { isLoggedIn } from "../session.js";
import { parseIngredient, renderIngredient, renderStep } from "../recipe/ingredient.js";
import { anchorFactor } from "../recipe/anchor.js";
import { formatDuration, serializeMarkdown } from "../recipe/markdown.js";
import { getSettings } from "../settings.js";
import { navigate, goBack, refresh } from "../router.js";

const FACTORS = [0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10];
const FACTOR_LABELS = { 0.5: "½", 1.5: "1½" };

function hostOf(url) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

function ingredientRow(parsed, view, onAnchor) {
  const part = renderIngredient(parsed, view);
  return h(
    "li",
    { class: "ingredient" },
    h("button", { class: "check", type: "button", "aria-pressed": "false", "aria-label": "Marcar ingrediente", onClick: (event) => {
      const row = event.currentTarget.closest(".ingredient");
      const on = row.classList.toggle("is-done");
      event.currentTarget.setAttribute("aria-pressed", String(on));
    } }, icon("check")),
    h(
      "span",
      { class: "ingredient-text" },
      part.quantity ? h("button", { class: "ingredient-quantity", type: "button", "aria-label": `Ajustar según ${part.name}`, onClick: () => onAnchor(parsed) }, `${part.quantity}${part.unit ? ` ${part.unit}` : ""}`) : null,
      part.quantity ? " " : null,
      part.name,
      part.note ? " " : null,
      part.note ? h("em", {}, part.note) : null,
    ),
  );
}

function missingView(outlet) {
  outlet.replaceChildren(h("div", { class: "view" }, h("p", { class: "empty" }, "No se encontró la receta."), h("a", { class: "btn btn-accent", href: "#/feed" }, "Volver al feed")));
}

function loadingView(outlet) {
  outlet.replaceChildren(
    h(
      "article",
      { class: "view view-detail" },
      h("div", { class: "hero" }, h("div", { class: "hero-photo hero-photo-empty" }, icon("fork-knife")), h("button", { class: "hero-button hero-back", type: "button", "aria-label": "Volver", onClick: () => goBack("/") }, icon("caret-left"))),
      h("div", { class: "detail-body detail-skeleton", "aria-hidden": "true" }, h("div", { class: "skeleton-line skeleton-title" }), h("div", { class: "skeleton-line" }), h("div", { class: "skeleton-line skeleton-short" })),
    ),
  );
}

function failedView(outlet, message, retry) {
  outlet.replaceChildren(
    h("div", { class: "view" }, h("p", { class: "empty" }, message), h("button", { class: "btn btn-accent btn-block", type: "button", onClick: retry }, "Reintentar"), h("a", { class: "btn btn-ghost btn-block", href: "#/" }, "Ir a mi recetario")),
  );
}

// Opens from what is saved when there is a copy, and checks with the server while the recipe is being read
export function detailView(outlet, id) {
  let alive = true;
  let teardown = () => {};

  const mount = (found) => {
    teardown();
    teardown = () => {};
    if (!found) return missingView(outlet);
    outlet.replaceChildren();
    teardown = buildDetail(outlet, found);
  };

  async function load() {
    loadingView(outlet);
    try {
      const found = await getRecipe(id);
      if (alive) mount(found);
    } catch (error) {
      if (alive) failedView(outlet, error.message, load);
    }
  }

  const saved = peekRecipe(id);
  if (!saved) {
    load();
  } else {
    mount(saved);
    if (navigator.onLine) {
      getRecipe(id)
        .then((fresh) => {
          if (!alive) return;
          if (!fresh) mount(null);
          else if (fresh.recipe.updatedAt !== saved.recipe.updatedAt) mount(fresh);
        })
        .catch(() => {});
    }
  }

  return () => {
    alive = false;
    teardown();
  };
}

function unavailableView(outlet) {
  outlet.replaceChildren(h("div", { class: "view view-status" }, h("p", { class: "empty" }, "Este enlace ya no está disponible."), h("a", { class: "btn btn-accent btn-block", href: "#/" }, "Ir a mi recetario")));
}

// A recipe shared by link opens without an account and cannot be edited
export function sharedView(outlet, token) {
  let alive = true;
  let teardown = () => {};

  async function load() {
    loadingView(outlet);
    try {
      const recipe = await getShared(token);
      if (!alive) return;
      outlet.replaceChildren();
      teardown = buildDetail(outlet, { recipe, owned: false, shareToken: token });
    } catch (error) {
      if (!alive) return;
      if (error.status === 404) unavailableView(outlet);
      else failedView(outlet, error.message, load);
    }
  }

  load();
  return () => {
    alive = false;
    teardown();
  };
}

// Shows the small thumbnail first and sharpens into the full photo once it has loaded
function heroPhoto(recipe) {
  const photo = h("img", { class: "hero-photo", src: recipe.thumbUrl || recipe.imageUrl, alt: "", decoding: "async" });
  if (!recipe.thumbUrl || recipe.thumbUrl === recipe.imageUrl) return photo;
  photo.classList.add("hero-photo-soft");
  const full = new Image();
  full.src = recipe.imageUrl;
  full
    .decode()
    .then(() => {
      photo.src = recipe.imageUrl;
      photo.classList.remove("hero-photo-soft");
    })
    .catch(() => photo.classList.remove("hero-photo-soft"));
  return photo;
}

function buildDetail(outlet, found) {
  const { recipe, owned, shareToken } = found;
  const view = { factor: 1, anchor: null, system: getSettings().units === "original" ? null : getSettings().units };
  const parsedGroups = recipe.ingredients.map((group) => ({ title: group.title, items: group.items.map(parseIngredient) }));

  const ingredientsHost = h("div", { class: "ingredient-groups" });
  const stepsHost = h("div", { class: "step-groups" });
  const servingsText = h("span", { class: "meta-servings" });
  const popover = h("div", { class: "popover", role: "dialog", "aria-label": "Ajustar cantidades" });
  const meta = h("div", { class: "meta" });

  function draw() {
    ingredientsHost.replaceChildren(
      ...parsedGroups.map((group) => h("div", { class: "group" }, group.title ? h("h3", { class: "group-title" }, group.title) : null, h("ul", { class: "ingredients" }, group.items.map((item) => ingredientRow(item, view, openAnchorSheet))))),
    );
    stepsHost.replaceChildren(
      ...recipe.steps.map((group) =>
        h("div", { class: "group" }, group.title ? h("h3", { class: "group-title" }, group.title) : null, h("ol", { class: "steps" }, group.items.map((item) => h("li", { class: "step" }, h("span", { class: "step-text" }, renderStep(item, view)))))),
      ),
    );
    if (recipe.servings) {
      const scaled = recipe.servings * view.factor;
      servingsText.textContent = Number.isInteger(scaled) ? String(scaled) : String(Math.round(scaled * 10) / 10).replace(".", ",");
    }
  }

  // Tapping a quantity asks how much of that ingredient there is and scales the rest from it
  function openAnchorSheet(parsed) {
    const base = renderIngredient(parsed, { factor: 1 });
    const input = h("input", { class: "input", type: "text", inputmode: "decimal", placeholder: `${base.quantity}${base.unit ? ` ${base.unit}` : ""}`, enterkeyhint: "done", autocomplete: "off", "aria-label": `Cantidad de ${base.name} que tienes` });
    const form = h("form", { class: "sheet-body" }, h("p", { class: "sheet-text" }, "Escribe cuánto tienes y el resto de la receta se ajusta."), input, h("button", { class: "btn btn-accent btn-block", type: "submit" }, "Ajustar receta"));
    const close = openSheet({ title: `Tengo de ${base.name}`, content: form });
    setTimeout(() => input.focus({ preventScroll: true }), 260);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      const result = anchorFactor(parsed, parseIngredient(input.value));
      if (result.error) return toast(result.error);
      view.factor = result.factor;
      view.anchor = { name: base.name.split(" ")[0] };
      close();
      paintFactor();
      draw();
    });
  }

  // Set once the popover exists, so the anchor sheet can move the slider
  let paintFactor = () => {};

  // Built once, so the slider keeps its place and the selection can animate
  const systems = [];
  function buildPopover() {
    const slider = h("input", {
      class: "slider",
      type: "range",
      min: "0",
      max: String(FACTORS.length - 1),
      step: "1",
      value: String(FACTORS.indexOf(view.factor)),
      "aria-label": "Multiplicar cantidades",
    });
    const label = h("span", { class: "slider-value" });
    const anchorRow = h("button", { class: "popover-row", type: "button", onClick: () => {
      view.factor = 1;
      view.anchor = null;
      paint();
      draw();
    } }, h("span", { class: "badge" }, icon("x")), h("span", {}, "Volver a × 1"));
    const nearest = () => FACTORS.reduce((best, factor, index) => (Math.abs(factor - view.factor) < Math.abs(FACTORS[best] - view.factor) ? index : best), 0);
    const paint = () => {
      const index = nearest();
      slider.value = String(index);
      label.textContent = view.anchor ? `Según ${view.anchor.name}` : `× ${FACTOR_LABELS[view.factor] ?? view.factor}`;
      slider.style.setProperty("--fill", `${(index / (FACTORS.length - 1)) * 100}%`);
      anchorRow.hidden = !view.anchor;
    };
    slider.addEventListener("input", () => {
      view.anchor = null;
      view.factor = FACTORS[Number(slider.value)];
      paint();
      draw();
    });
    paintFactor = paint;
    paint();

    const systemRow = (system, badgeText, text) => {
      const badge = h("span", { class: "badge" }, badgeText);
      systems.push([system, badge]);
      return h("button", { class: "popover-row", type: "button", onClick: () => {
        view.system = view.system === system ? null : system;
        paintSystems();
        draw();
      } }, badge, h("span", {}, text));
    };

    popover.replaceChildren(
      h("div", { class: "popover-top" }, slider, label),
      anchorRow,
      h("div", { class: "popover-line" }),
      systemRow("metric", "M", "Convertir a métrico"),
      systemRow("us", "US", "Convertir a estándar (US)"),
    );
    paintSystems();
  }

  function paintSystems() {
    systems.forEach(([system, badge]) => badge.classList.toggle("badge-on", view.system === system));
  }

  function metaChip(iconName, text, onClick) {
    const content = [icon(iconName), typeof text === "string" ? h("span", {}, text) : text];
    return onClick ? h("button", { class: "meta-item meta-button", type: "button", "aria-expanded": "false", onClick }, content) : h("span", { class: "meta-item" }, content);
  }

  let toggle = null;
  const isOpen = () => popover.classList.contains("popover-open");
  const setPopover = (open) => {
    popover.classList.toggle("popover-open", open);
    toggle?.setAttribute("aria-expanded", String(open));
  };
  const togglePopover = (event) => {
    toggle = event.currentTarget;
    setPopover(!isOpen());
  };
  const closeOnOutside = (event) => {
    if (isOpen() && !event.target.closest(".meta-wrap")) setPopover(false);
  };
  const closeOnEscape = (event) => {
    if (event.key === "Escape" && isOpen()) setPopover(false);
  };
  document.addEventListener("pointerdown", closeOnOutside);
  document.addEventListener("keydown", closeOnEscape);

  const host = hostOf(recipe.sourceUrl);
  if (host) meta.append(h("a", { class: "meta-item meta-link", href: recipe.sourceUrl, target: "_blank", rel: "noopener noreferrer" }, icon("link"), h("span", {}, host)));
  if (recipe.servings) meta.append(metaChip("users", servingsText, togglePopover));
  else meta.append(metaChip("users", "Ajustar", togglePopover));
  if (recipe.minutes) meta.append(metaChip("clock", formatDuration(recipe.minutes)));

  const menuButton = h("button", { class: "hero-button hero-more", type: "button", "aria-label": "Más opciones" }, icon("dots-three"));
  menuButton.addEventListener("click", () => {
    const items = owned
      ? [
          { icon: "pencil-simple", label: "Editar", onClick: () => navigate(`/edit/${encodeURIComponent(recipe.id)}`) },
          isLoggedIn() ? { icon: "share-network", label: "Compartir enlace", onClick: () => shareLink() } : null,
          isLoggedIn() && recipe.shared ? { icon: "prohibit", label: "Dejar de compartir", onClick: () => unshare() } : null,
          { icon: "file-arrow-down", label: "Exportar Markdown", onClick: () => exportMarkdown() },
          isLoggedIn() ? { icon: recipe.visibility === "public" ? "lock-simple" : "globe-hemisphere-west", label: recipe.visibility === "public" ? "Pasar a privada" : "Publicar en el feed", onClick: () => toggleVisibility() } : null,
          { icon: "trash", label: "Eliminar", danger: true, onClick: () => removeWithUndo() },
        ]
      : [
          { icon: "bookmark-simple", label: "Guardar en mi recetario", onClick: () => saveCopy() },
          { icon: "file-arrow-down", label: "Exportar Markdown", onClick: () => exportMarkdown() },
          shareToken ? null : { icon: "flag", label: "Reportar", onClick: () => openReportSheet() },
        ];
    openMenu(menuButton, items.filter(Boolean));
  });

  function exportMarkdown() {
    downloadText(`${slugify(recipe.title)}.md`, serializeMarkdown(recipe));
  }

  function openReportSheet() {
    let close;
    const send = async (reason) => {
      close();
      try {
        await reportRecipe(recipe.id, reason);
        toast("Gracias, la revisaremos");
      } catch (error) {
        toast(error.message);
      }
    };
    const reasons = ["Spam o publicidad", "Contenido inapropiado", "No es una receta", "Otro motivo"];
    close = openSheet({
      title: "Reportar receta",
      content: h("div", { class: "sheet-options" }, reasons.map((reason) => h("button", { class: "sheet-option", type: "button", onClick: () => send(reason) }, h("span", { class: "sheet-option-text" }, h("strong", {}, reason))))),
    });
  }

  async function saveCopy() {
    if (shareToken && !isLoggedIn()) {
      toast("Entra para guardar esta receta", { action: { label: "Entrar", onClick: () => navigate("/login") } });
      return;
    }
    try {
      const copy = shareToken ? await copySharedToMine(shareToken) : await copyToMine(recipe.id);
      toast("Guardada en tu recetario", shareToken ? { action: { label: "Ver", onClick: () => navigate(`/recipe/${encodeURIComponent(copy.id)}`) } } : undefined);
    } catch (error) {
      toast(error.message);
    }
  }

  async function copyLink(url) {
    try {
      await navigator.clipboard.writeText(url);
      toast("Enlace copiado");
    } catch {
      toast(url, { duration: 8000 });
    }
  }

  async function shareLink() {
    try {
      const url = await createShareLink(recipe.id);
      recipe.shared = true;
      if (!navigator.share) return copyLink(url);
      await navigator.share({ title: recipe.title, url }).catch((error) => {
        if (error.name !== "AbortError") return copyLink(url);
      });
    } catch (error) {
      toast(error.message);
    }
  }

  async function unshare() {
    try {
      await stopSharing(recipe.id);
      recipe.shared = false;
      toast("Ya no se comparte");
    } catch (error) {
      toast(error.message);
    }
  }

  async function toggleVisibility() {
    const visibility = recipe.visibility === "public" ? "private" : "public";
    try {
      await saveRecipe({ ...recipe, visibility });
      toast(visibility === "public" ? "Receta publicada en el feed" : "La receta ahora es privada");
      refresh();
    } catch (error) {
      toast(error.message);
    }
  }

  async function removeWithUndo() {
    await removeRecipe(recipe.id);
    navigate("/");
    toast("Receta eliminada", {
      duration: 5000,
      action: {
        label: "Deshacer",
        onClick: async () => {
          await restoreRecipe(recipe);
          refresh();
        },
      },
    });
  }

  const hero = h(
    "div",
    { class: "hero" },
    recipe.imageUrl ? heroPhoto(recipe) : h("div", { class: "hero-photo hero-photo-empty" }, icon("fork-knife")),
    h("button", { class: "hero-button hero-back", type: "button", "aria-label": "Volver", onClick: () => goBack(owned || shareToken ? "/" : "/feed") }, icon("caret-left")),
    menuButton,
  );

  outlet.append(
    h(
      "article",
      { class: "view view-detail" },
      hero,
      h(
        "div",
        { class: "detail-body" },
        h("h1", { class: "detail-title" }, recipe.title),
        h("div", { class: "meta-wrap" }, meta, popover),
        recipe.description ? h("p", { class: "detail-description" }, recipe.description) : null,
        recipe.tags.length ? h("div", { class: "tags" }, recipe.tags.map((tag) => h("span", { class: "tag" }, tag))) : null,
        h("hr", { class: "divider" }),
        h("section", { class: "block" }, h("h2", { class: "block-title" }, "Ingredientes"), ingredientsHost),
        h("section", { class: "block" }, h("h2", { class: "block-title" }, "Pasos"), stepsHost),
        recipe.notes ? h("section", { class: "block" }, h("h2", { class: "block-title" }, "Notas"), h("p", { class: "notes" }, recipe.notes)) : null,
      ),
    ),
  );

  buildPopover();
  draw();

  return () => {
    document.removeEventListener("pointerdown", closeOnOutside);
    document.removeEventListener("keydown", closeOnEscape);
  };
}
