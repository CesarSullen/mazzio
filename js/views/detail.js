import { h, icon, toast, openMenu, openSheet, slugify, downloadText } from "../ui.js";
import { getRecipe, copyToMine, removeRecipe, restoreRecipe, saveRecipe, reportRecipe } from "../api.js";
import { isLoggedIn } from "../session.js";
import { parseIngredient, renderIngredient, renderStep } from "../recipe/ingredient.js";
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

function ingredientRow(parsed, view) {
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
      part.quantity ? h("strong", {}, `${part.quantity}${part.unit ? ` ${part.unit}` : ""}`) : null,
      part.quantity ? " " : null,
      part.name,
      part.note ? " " : null,
      part.note ? h("em", {}, part.note) : null,
    ),
  );
}

export async function detailView(outlet, id) {
  const found = await getRecipe(id);
  if (!found) {
    outlet.append(h("div", { class: "view" }, h("p", { class: "empty" }, "No se encontró la receta."), h("a", { class: "btn btn-accent", href: "#/feed" }, "Volver al feed")));
    return;
  }

  const { recipe, owned } = found;
  const view = { factor: 1, system: getSettings().units === "original" ? null : getSettings().units };
  const parsedGroups = recipe.ingredients.map((group) => ({ title: group.title, items: group.items.map(parseIngredient) }));

  const ingredientsHost = h("div", { class: "ingredient-groups" });
  const stepsHost = h("div", { class: "step-groups" });
  const servingsText = h("span", { class: "meta-servings" });
  const popover = h("div", { class: "popover", hidden: true });
  const meta = h("div", { class: "meta" });

  function draw() {
    ingredientsHost.replaceChildren(
      ...parsedGroups.map((group) => h("div", { class: "group" }, group.title ? h("h3", { class: "group-title" }, group.title) : null, h("ul", { class: "ingredients" }, group.items.map((item) => ingredientRow(item, view))))),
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

  function drawPopover() {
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
    const paint = () => {
      const index = Number(slider.value);
      view.factor = FACTORS[index];
      label.textContent = `× ${FACTOR_LABELS[view.factor] ?? view.factor}`;
      slider.style.setProperty("--fill", `${(index / (FACTORS.length - 1)) * 100}%`);
    };
    slider.addEventListener("input", () => {
      paint();
      draw();
    });
    paint();

    const systemRow = (system, badge, text) =>
      h("button", { class: "popover-row", type: "button", onClick: () => {
        view.system = view.system === system ? null : system;
        drawPopover();
        draw();
      } }, h("span", { class: `badge${view.system === system ? " badge-on" : ""}` }, badge), h("span", {}, text));

    popover.replaceChildren(
      h("div", { class: "popover-top" }, slider, label),
      h("div", { class: "popover-line" }),
      systemRow("metric", "M", "Convertir a métrico"),
      systemRow("us", "US", "Convertir a estándar (US)"),
    );
  }

  function metaChip(iconName, text, onClick) {
    const content = [icon(iconName), typeof text === "string" ? h("span", {}, text) : text];
    return onClick ? h("button", { class: "meta-item meta-button", type: "button", "aria-expanded": "false", onClick }, content) : h("span", { class: "meta-item" }, content);
  }

  let toggle = null;
  const closePopover = () => {
    popover.hidden = true;
    toggle?.setAttribute("aria-expanded", "false");
  };
  const togglePopover = (event) => {
    toggle = event.currentTarget;
    popover.hidden = !popover.hidden;
    toggle.setAttribute("aria-expanded", String(!popover.hidden));
    if (!popover.hidden) drawPopover();
  };
  const closeOnOutside = (event) => {
    if (!popover.hidden && !event.target.closest(".meta-wrap")) closePopover();
  };
  document.addEventListener("pointerdown", closeOnOutside);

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
          { icon: "file-arrow-down", label: "Exportar Markdown", onClick: () => exportMarkdown() },
          isLoggedIn() ? { icon: recipe.visibility === "public" ? "lock-simple" : "globe-hemisphere-west", label: recipe.visibility === "public" ? "Pasar a privada" : "Publicar en el feed", onClick: () => toggleVisibility() } : null,
          { icon: "trash", label: "Eliminar", danger: true, onClick: () => removeWithUndo() },
        ]
      : [
          { icon: "bookmark-simple", label: "Guardar en mi recetario", onClick: () => saveCopy() },
          { icon: "file-arrow-down", label: "Exportar Markdown", onClick: () => exportMarkdown() },
          { icon: "flag", label: "Reportar", onClick: () => openReportSheet() },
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
    try {
      await copyToMine(recipe.id);
      toast("Guardada en tu recetario");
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
    recipe.imageUrl ? h("img", { class: "hero-photo", src: recipe.imageUrl, alt: "", decoding: "async" }) : h("div", { class: "hero-photo hero-photo-empty" }, icon("fork-knife")),
    h("button", { class: "hero-button hero-back", type: "button", "aria-label": "Volver", onClick: () => goBack(owned ? "/" : "/feed") }, icon("caret-left")),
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

  draw();

  return () => document.removeEventListener("pointerdown", closeOnOutside);
}
